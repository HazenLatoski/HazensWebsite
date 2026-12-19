import pandas as pd
from datetime import datetime, timedelta
import matplotlib.pyplot as plt
import random
import math


# --- 1. MARKET CLASS ---
class Market:
    def __init__(self, inflation_rate: float = 0.03, hysa_rate: float = 0.04, stock_market_rate: float = 0.08):
        self.inflation_rate = inflation_rate
        self.hysa_rate = hysa_rate
        self.stock_market_rate = stock_market_rate


# --- 2. ACCOUNT CLASS ---
class Account:
    def __init__(
        self,
        name: str,
        account_type: str,
        balance: float,
        is_liquid: bool = True,
        contribution_amount: float = 0.0,
        contribution_frequency_days: int = 14,
        employer_match_pct: float = 0.0,
        is_pre_tax: bool = False,
        contribution_basis: float = None,
    ):
        self.name = name
        # Backward compatibility: "hyse" was the old name for HYSA.
        raw_type = str(account_type).strip().lower()
        self.account_type = "hysa" if raw_type == "hyse" else raw_type  # checking, hysa, hsa, roth_ira, 401k, brokerage
        self.balance = float(balance)
        self.is_liquid = is_liquid  # True for checking/brokerage; False can restrict retirement/HSA access
        
        # Automated contribution & employer match settings
        self.contribution_amount = contribution_amount
        self.contribution_frequency_days = contribution_frequency_days
        self.employer_match_pct = employer_match_pct if self.account_type == "401k" else 0.0
        # 401(k)/HSA contributions are payroll deductions by default (pre-tax).
        # Other accounts can opt into payroll-deducted/pre-tax handling with is_pre_tax=True.
        self.is_pre_tax = bool(is_pre_tax or self.account_type in ("401k", "hsa"))

        # Roth IRA basis tracking. Contributions (not earnings) can be withdrawn
        # penalty-free. Simplified assumption: initial Roth balance is basis unless
        # contribution_basis is explicitly provided.
        if contribution_basis is None:
            if self.account_type == "roth_ira":
                self.contribution_basis = max(0.0, float(balance))
            else:
                self.contribution_basis = 0.0
        else:
            self.contribution_basis = max(0.0, min(float(contribution_basis), float(balance)))

    def deposit(self, amount: float):
        """Adds funds to the account balance."""
        if amount > 0:
            self.balance += amount
            if self.account_type == "roth_ira":
                self.contribution_basis += amount

    def withdraw(self, amount: float, current_age: float, person=None) -> float:
        """
        Attempts to withdraw an amount from this account.
        If insufficient, drains the account to 0 and returns the remaining shortfall.

        Roth IRA (simplified): contributions/basis are withdrawn first and are not
        penalized. Earnings withdrawn before age 59.5 from a non-liquid Roth IRA
        incur a 10% early-withdrawal penalty proxy. This model does not apply
        income tax on early Roth earnings withdrawals and does not model the
        5-year rule.
        """
        if amount <= 0:
            return 0.0

        if self.account_type == "roth_ira":
            basis = min(self.balance, max(0.0, float(getattr(self, "contribution_basis", 0.0) or 0.0)))
            earnings = max(0.0, self.balance - basis)

            # Contributions/basis come out first, penalty-free.
            take_basis = min(amount, basis)
            remaining = amount - take_basis
            if remaining <= 0:
                self.balance -= take_basis
                self.contribution_basis = basis - take_basis
                return 0.0

            # Earnings: penalized before 59.5 for non-liquid retirement account.
            penalty_applies = (not self.is_liquid) and current_age < 59.5
            earnings_multiplier = 1.10 if penalty_applies else 1.0
            effective_earnings_needed = remaining * earnings_multiplier

            if earnings >= effective_earnings_needed:
                self.balance -= (take_basis + effective_earnings_needed)
                self.contribution_basis = basis - take_basis
                return 0.0

            # Drain account completely; return uncovered requested amount.
            covered_earnings_amount = earnings / earnings_multiplier if earnings_multiplier > 0 else earnings
            covered_total = take_basis + covered_earnings_amount
            self.balance = 0.0
            self.contribution_basis = 0.0
            return max(0.0, amount - covered_total)

        effective_amount = amount
        # Simplified early-withdrawal penalty proxy:
        # - 401(k): 10% penalty before 59.5 when non-liquid.
        # - HSA: 20% penalty before 65 when non-liquid (non-qualified proxy; taxes not modeled separately).
        if not self.is_liquid and self.account_type == "401k" and current_age < 59.5:
            effective_amount *= 1.10
        elif not self.is_liquid and self.account_type == "hsa" and current_age < 65:
            effective_amount *= 1.20

        if self.balance >= effective_amount:
            self.balance -= effective_amount
            return 0.0

        shortfall = effective_amount - self.balance
        self.balance = 0.0
        return shortfall


# --- 3. TAX CLASS ---
def default_tax_settings():
    """Returns editable tax settings used by the simulator/UI."""
    return {
        "mode": "detailed",  # "detailed" or "effective"
        "effective_tax_rate": 0.25,
        "fica_rate": 0.0765,
        "state_tax_rate": 0.05,
        "standard_deduction_single": 16100.0,
        # Single-filer bracket upper limits and marginal rates. The last bracket
        # uses limit=None to represent "above previous limit".
        "federal_brackets_single": [
            {"limit": 12400.0, "rate": 0.10},
            {"limit": 50400.0, "rate": 0.12},
            {"limit": 105700.0, "rate": 0.22},
            {"limit": None, "rate": 0.24},
        ],
    }


def normalize_tax_settings(settings=None):
    """Normalizes/validates tax settings while preserving backward compatibility."""
    defaults = default_tax_settings()
    src = settings if isinstance(settings, dict) else {}

    mode = str(src.get("mode", defaults["mode"]) or defaults["mode"]).strip().lower()
    if mode not in {"detailed", "effective"}:
        mode = defaults["mode"]

    def _num(key, cast=float):
        value = src.get(key, defaults[key])
        try:
            return cast(value)
        except Exception:
            return defaults[key]

    normalized = {
        "mode": mode,
        "effective_tax_rate": float(_num("effective_tax_rate", float)),
        "fica_rate": float(_num("fica_rate", float)),
        "state_tax_rate": float(_num("state_tax_rate", float)),
        "standard_deduction_single": float(_num("standard_deduction_single", float)),
        "federal_brackets_single": [],
    }

    brackets = src.get("federal_brackets_single", defaults["federal_brackets_single"])
    if not isinstance(brackets, list) or not brackets:
        brackets = defaults["federal_brackets_single"]

    cleaned = []
    for b in brackets:
        if not isinstance(b, dict):
            continue
        rate = b.get("rate", 0.0)
        limit = b.get("limit", None)
        try:
            rate = float(rate)
        except Exception:
            continue
        if limit in (None, "", "None", "inf", "infinity"):
            limit_val = None
        else:
            try:
                limit_val = float(limit)
            except Exception:
                continue
            if limit_val <= 0:
                continue
        cleaned.append({"limit": limit_val, "rate": rate})

    # Ensure there is exactly one open-ended top bracket.
    if not cleaned:
        cleaned = list(defaults["federal_brackets_single"])
    cleaned.sort(key=lambda x: (float("inf") if x["limit"] is None else x["limit"]))
    has_open = False
    final = []
    for b in cleaned:
        if b["limit"] is None:
            if has_open:
                continue
            has_open = True
        final.append(b)
    if not has_open:
        final[-1] = {"limit": None, "rate": final[-1]["rate"]}
    normalized["federal_brackets_single"] = final
    return normalized


class TaxCalculator:
    BASE_STANDARD_DEDUCTION_2026 = 16100.0  # 2026 Single Filer Standard Deduction

    @classmethod
    def calculate_annual_taxes(
        cls,
        gross_income: float,
        age: float,
        inflation_factor: float = 1.0,
        filing_status: str = "single",
        tax_settings: dict = None,
    ) -> float:
        """
        Calculates annual taxes using either detailed brackets/rates or a single
        effective tax rate. Detailed mode uses inflation-indexed standard
        deduction and federal bracket limits; Married Filing Jointly doubles both.
        """
        if gross_income <= 0:
            return 0.0

        settings = normalize_tax_settings(tax_settings)
        if settings["mode"] == "effective":
            return gross_income * float(settings["effective_tax_rate"])

        joint = str(filing_status or "single").strip().lower() in {
            "married_filing_jointly", "married", "mfj", "joint"
        }
        multiplier = 2.0 if joint else 1.0

        # 1. FICA (applies to all gross wages)
        fica = gross_income * float(settings["fica_rate"])

        # 2. Federal Taxable Income (Gross minus Inflation-Adjusted Standard Deduction)
        std_deduction = float(settings["standard_deduction_single"]) * multiplier * inflation_factor
        taxable_income = max(0.0, gross_income - std_deduction)

        # Inflation-indexed Federal Tax Brackets (single base, doubled for joint filers)
        fed_tax = 0.0
        prev_limit = 0.0
        for bracket in settings["federal_brackets_single"]:
            rate = float(bracket["rate"])
            limit = bracket.get("limit")
            upper = float("inf") if limit is None else float(limit) * multiplier * inflation_factor
            if taxable_income <= prev_limit:
                break
            taxed_amount = min(taxable_income, upper) - prev_limit
            if taxed_amount > 0:
                fed_tax += taxed_amount * rate
            prev_limit = upper
            if taxable_income <= upper:
                break

        # 3. State Tax (flat rate on gross income)
        state_tax = gross_income * float(settings["state_tax_rate"])

        return fica + fed_tax + state_tax

    @classmethod
    def calculate_biweekly_withholding(
        cls,
        biweekly_gross: float,
        age: float,
        inflation_factor: float = 1.0,
        filing_status: str = "single",
        tax_settings: dict = None,
    ) -> float:
        """
        Projects what the biweekly paycheck would be over a full year (26 pay periods),
        calculates the annual tax, and divides by 26.
        """
        projected_annual_income = biweekly_gross * 26.0
        projected_annual_tax = cls.calculate_annual_taxes(
            projected_annual_income, age, inflation_factor, filing_status, tax_settings
        )
        return projected_annual_tax / 26.0


# --- 4. INCOME SOURCE CLASS ---
class IncomeSource:
    def __init__(self, name: str, annual_income: float, start_date: str, end_date: str = None):
        self.name = name
        self.annual_income = annual_income
        self.start_date = datetime.strptime(start_date, "%Y-%m-%d")
        self.end_date = datetime.strptime(end_date, "%Y-%m-%d") if end_date else None

    def is_active(self, current_date: datetime) -> bool:
        """Checks if this specific income source is active on the given date."""
        if self.start_date and current_date < self.start_date:
            return False
        if self.end_date and current_date > self.end_date:
            return False
        return True


# --- 5. PERSON CLASS ---
class Person:
    def __init__(
        self,
        name: str,
        age: float,
        retirement_date: str = None,
        filing_status: str = "single",
        spouse_name: str = None,
    ):
        self.name = name
        self.age = age
        self.retirement_date = datetime.strptime(retirement_date, "%Y-%m-%d") if retirement_date else None

        status = str(filing_status or "single").strip().lower()
        self.filing_status = (
            "married_filing_jointly"
            if status in {"married_filing_jointly", "married", "mfj", "joint"}
            else "single"
        )
        self.spouse_name = str(spouse_name).strip() if spouse_name else None
        self.income_sources = []
        self.accounts = []

        # Year-to-date trackers for end-of-year tax reconciliation
        self.ytd_gross_income = 0.0
        self.ytd_taxes_withheld = 0.0

    @property
    def is_married_filing_jointly(self) -> bool:
        return self.filing_status == "married_filing_jointly"

    def add_income_source(self, source: IncomeSource):
        self.income_sources.append(source)

    def is_retired(self, current_date: datetime) -> bool:
        return self.retirement_date is not None and current_date >= self.retirement_date

    def unlock_eligible_accounts(self, current_date: datetime):
        """
        Mark retirement/HSA accounts as liquid when account access requirements
        are met. If a retirement date is set, require retirement as well.
        """
        retirement_ok = (self.retirement_date is None) or self.is_retired(current_date)
        for acc in self.accounts:
            if acc.account_type in ("401k", "roth_ira", "roth", "trad_ira"):
                if retirement_ok and self.age >= 59.5:
                    acc.is_liquid = True
            elif acc.account_type == "hsa":
                if retirement_ok and self.age >= 65:
                    acc.is_liquid = True

    def get_total_active_biweekly_gross(self, current_date: datetime, inflation_factor: float) -> float:
        """Sums up the biweekly gross across all active income sources for today."""
        if self.is_retired(current_date):
            return 0.0
        
        total_biweekly = 0.0
        for source in self.income_sources:
            if source.is_active(current_date):
                adjusted_annual = source.annual_income * inflation_factor
                total_biweekly += adjusted_annual / 26.0
        return total_biweekly

    def add_account(self, account: Account):
        self.accounts.append(account)

    def get_total_net_worth(self) -> float:
        return sum(acc.balance for acc in self.accounts)

    def get_checking_account(self) -> Account:
        for acc in self.accounts:
            if acc.account_type == "checking":
                return acc
        return self.accounts[0] if self.accounts else None

    def pay_amount(self, amount: float) -> float:
        """
        Pays an amount using accounts in priority order:
        checking, HYSA/HSA, brokerage, roth_ira, 401k.
        Returns any remaining unpaid shortfall.
        """
        remaining = amount
        priority = {
            "checking": 0,
            "hyse": 1,  # legacy alias
            "hysa": 1,
            "hsa": 1,
            "brokerage": 2,
            "roth_ira": 3,
            "roth": 3,   # alias
            "401k": 4,
        }
        ordered_accounts = sorted(
            list(enumerate(self.accounts)),
            key=lambda item: (priority.get(item[1].account_type, 99), item[0]),
        )

        for _, acc in ordered_accounts:
            if remaining <= 0:
                break
            if acc.balance > 0:
                remaining = acc.withdraw(remaining, self.age, person=self)

        return remaining


# --- 6. HOUSEHOLD CLASS ---
class Household:
    def __init__(self, name: str = "Household"):
        self.name = name
        self.people = []
        self.expense_manager = None

    def add_person(self, person: Person):
        self.people.append(person)

    def set_expense_manager(self, manager: 'ExpenseManager'):
        self.expense_manager = manager

    def get_total_net_worth(self) -> float:
        return sum(p.get_total_net_worth() for p in self.people)

    def get_total_liquid_net_worth(self) -> float:
        return sum(sum(acc.balance for acc in p.accounts if acc.is_liquid) for p in self.people)

    def process_expense(self, total_expense: float) -> float:
        """
        Splits the expense equally among all people in the household.
        If one person's accounts run out, the next person's accounts take the remaining balance.
        Returns the total successfully paid amount.
        """
        if not self.people:
            return 0.0

        split_amount = total_expense / len(self.people)
        total_paid = 0.0
        
        for person in self.people:
            initial_remaining = split_amount
            shortfall = person.pay_amount(initial_remaining)
            paid_by_person = initial_remaining - shortfall
            total_paid += paid_by_person

            if shortfall > 0:
                uncovered = shortfall
                for other_person in self.people:
                    if other_person != person and uncovered > 0:
                        other_shortfall = other_person.pay_amount(uncovered)
                        paid_by_other = uncovered - other_shortfall
                        total_paid += paid_by_other
                        uncovered = other_shortfall

                if uncovered > 0:
                    print(f"WARNING: Household expense could not be fully paid! Uncovered shortfall: ${uncovered:,.2f}")
        return total_paid


# --- 7. EXPENSE MANAGER CLASS ---
class ExpenseManager:
    def __init__(self, excel_path: str = None):
        self.expenses = self.load_expenses_from_excel(excel_path) if excel_path else []

    def load_expenses_from_excel(self, path: str):
        try:
            df = pd.read_excel(path)
            df.columns = [str(col).strip().lower() for col in df.columns]
            
            expenses = []
            for _, row in df.iterrows():
                raw_start = row.get('startdate', datetime.today())
                start_date = pd.to_datetime(raw_start, errors='coerce')
                if pd.isna(start_date):
                    start_date = pd.Timestamp(datetime.today())

                raw_end = row.get('enddate', None)
                end_date = pd.to_datetime(raw_end, errors='coerce') if pd.notna(raw_end) else None

                try:
                    freq = int(row.get('frequency', 30))
                except (ValueError, TypeError):
                    freq = 30

                adjusts_inf = row.get('adjustswithinflation', True)
                if isinstance(adjusts_inf, str):
                    adjusts_inf = adjusts_inf.strip().lower() in ['true', 'yes', '1', 'true.0']
                else:
                    adjusts_inf = bool(adjusts_inf)

                is_pre_tax = row.get('ispretax', False)
                if isinstance(is_pre_tax, str):
                    is_pre_tax = is_pre_tax.strip().lower() in ['true', 'yes', '1', 'true.0']
                else:
                    is_pre_tax = bool(is_pre_tax)

                expenses.append({
                    'name': str(row.get('name', 'Unnamed Expense')),
                    'value': float(row.get('value', 0.0)),
                    'start_date': start_date,
                    'end_date': end_date,
                    'frequency_days': freq,
                    'adjusts_with_inflation': adjusts_inf,
                    'is_pre_tax': is_pre_tax,
                })
            return expenses
        except FileNotFoundError:
            print(f"Excel file not found at {path}. Returning empty expense list.")
            return []

    def save_expenses_to_excel(self, path: str):
        rows = []
        for exp in self.expenses:
            rows.append({
                'Name': exp.get('name', ''),
                'Value': exp.get('value', 0.0),
                'StartDate': self._fmt_date(exp.get('start_date')),
                'EndDate': self._fmt_date(exp.get('end_date')),
                'Frequency': exp.get('frequency_days', 30),
                'AdjustsWithInflation': bool(exp.get('adjusts_with_inflation', True)),
                'IsPreTax': bool(exp.get('is_pre_tax', False)),
            })
        df = pd.DataFrame(rows, columns=['Name', 'Value', 'StartDate', 'EndDate', 'Frequency', 'AdjustsWithInflation', 'IsPreTax'])
        df.to_excel(path, index=False)

    @staticmethod
    def _fmt_date(value):
        if value is None or (isinstance(value, float) and pd.isna(value)):
            return ''
        if isinstance(value, str):
            return value
        if hasattr(value, 'strftime'):
            return value.strftime('%Y-%m-%d')
        return str(value)


# --- 8. SCENARIO / SIMULATION ENGINE ---
class Scenario:
    def __init__(
        self,
        household: Household,
        start_date: str,
        end_date: str,
        market: Market = None,
        tax_settings: dict = None,
        market_variation: dict = None,
        emergency_expense: dict = None,
        rng=None,
        verbose: bool = True,
        history_sample: str = "daily",   # "daily" or "monthly"
        record_ledgers: bool = True,
        record_account_series: bool = True,
    ):
        self.household = household
        self.start_date = datetime.strptime(start_date, "%Y-%m-%d")
        self.end_date = datetime.strptime(end_date, "%Y-%m-%d")
        self.base_year = 2026
        self.market = market if market else Market()
        self.tax_settings = normalize_tax_settings(tax_settings)
        self.market_variation = market_variation or {}
        self.emergency_expense = emergency_expense or {}
        self.rng = rng or random.Random()
        self.verbose = verbose
        self.history_sample = history_sample
        self.record_ledgers = bool(record_ledgers)
        self.record_account_series = bool(record_account_series)
        
        # History tracking for net worth plotting
        self.history_dates = []
        self.history_liquid_nw = []
        self.history_total_nw = []

        # Market condition history (recorded monthly) for plotting/Monte Carlo.
        self.market_history_dates = []
        self.market_history_inflation = []
        self.market_history_hysa = []
        self.market_history_stock = []

        # Detailed daily ledger for flexible date-range aggregation
        self.daily_income_records = []  # List of dicts: {'date': dt, 'person': name, 'amount': val}
        self.daily_expense_records = [] # List of dicts: {'date': dt, 'expense_name': name, 'amount': val, 'is_pre_tax': bool}

        # Payroll deduction ledger (pre-tax account contributions and pre-tax expenses)
        self.payroll_deduction_records = []

        # Per-account balance history (real 2026 dollars), populated during simulation.
        # Only pre-build when requested (Monte Carlo disables this to save memory).
        self.account_series = []
        if self.record_account_series:
            for person in self.household.people:
                for acc in person.accounts:
                    self.account_series.append({
                        "label": f"{person.name} - {acc.name}",
                        "person": person.name,
                        "account": acc.name,
                        "values": [],
                    })

        # Pre-tax expenses due between paydays are withheld from the next paycheck.
        self.pending_pre_tax_expenses = 0.0

    def _should_record_history(self, current_date):
        if self.history_sample == "daily":
            return True
        # Monthly sampling: start date, 1st of each month, and end date.
        return (
            current_date == self.start_date
            or current_date.day == 1
            or current_date == self.end_date
        )

    @staticmethod
    def _as_datetime(value):
        """Normalizes pandas Timestamp values to datetime for date math."""
        if hasattr(value, "to_pydatetime"):
            return value.to_pydatetime()
        return value

    def _expense_nominal_value(self, exp, inflation_factor):
        """Returns the nominal (future-year) amount for one expense occurrence."""
        value = float(exp.get('value', 0.0) or 0.0)
        if exp.get('adjusts_with_inflation', True):
            value *= inflation_factor
        return value

    def _record_due_pre_tax_expenses(self, current_date, inflation_factor):
        """
        Logs pre-tax expenses that are due today and returns their total.
        The cash is withheld from the next paycheck, before tax and before the
        net deposit reaches checking.
        """
        if not self.household.expense_manager:
            return 0.0

        due_total = 0.0
        for exp in self.household.expense_manager.expenses:
            if not exp.get('is_pre_tax', False):
                continue

            exp_start = self._as_datetime(exp.get('start_date'))
            exp_end = self._as_datetime(exp.get('end_date'))
            if exp_start is None or current_date < exp_start:
                continue
            if exp_end is not None and current_date > exp_end:
                continue

            days_since_start = (current_date - exp_start).days
            freq_days = int(exp.get('frequency_days', 30) or 30)
            if freq_days <= 0 or days_since_start < 0 or (days_since_start % freq_days) != 0:
                continue

            nominal_value = self._expense_nominal_value(exp, inflation_factor)
            name = exp.get('name', 'Unnamed Expense')
            if self.record_ledgers:
                self.daily_expense_records.append({
                    'date': current_date,
                    'expense_name': name,
                    'amount': nominal_value,
                    'is_pre_tax': True,
                })
            due_total += nominal_value
        return due_total

    def _apply_pre_tax_account_deductions(
        self, person, current_date, days_since_sim_start, inflation_factor, available_gross
    ):
        """
        Withholds 401k/other pre-tax contributions from gross pay rather than
        from checking. Returns (deduction ledger entries, remaining gross).
        """
        deductions = []
        remaining = available_gross
        for acc in person.accounts:
            if remaining <= 0:
                break
            if acc.account_type == "checking" or acc.contribution_amount <= 0:
                continue
            if not getattr(acc, "is_pre_tax", False):
                continue
            if acc.contribution_frequency_days <= 0:
                continue
            if days_since_sim_start % acc.contribution_frequency_days != 0:
                continue

            nominal_contrib = acc.contribution_amount * inflation_factor
            actual_deduction = min(remaining, nominal_contrib)
            if actual_deduction <= 0:
                continue

            acc.deposit(actual_deduction)
            if acc.account_type == "401k" and acc.employer_match_pct > 0:
                acc.deposit(actual_deduction * acc.employer_match_pct)

            record = {
                "date": current_date,
                "person": person.name,
                "source": acc.name,
                "kind": "account_contribution",
                "amount": actual_deduction,
            }
            deductions.append(record)
            if self.record_ledgers:
                self.payroll_deduction_records.append(record)
            remaining -= actual_deduction
        return deductions, remaining

    def _deposit_net_pay(
        self,
        person,
        current_date,
        gross,
        account_deductions,
        expense_deduction,
        inflation_factor,
        withheld_tax=None,
        filing_status=None,
        tax_group=None,
    ):
        """Taxes the remaining gross after pre-tax deductions and deposits net pay.

        ``withheld_tax`` is supplied by the payroll group so Married Filing
        Jointly couples can be taxed on their combined wages. When omitted,
        the person is taxed individually.
        """
        checking = person.get_checking_account()
        total_pre_tax = sum(item["amount"] for item in account_deductions) + expense_deduction
        taxable_gross = max(0.0, gross - total_pre_tax)

        if withheld_tax is None:
            withheld_tax = TaxCalculator.calculate_biweekly_withholding(
                taxable_gross, person.age, inflation_factor, person.filing_status, self.tax_settings
            )
        withheld_tax = max(0.0, float(withheld_tax))
        net_pay = max(0.0, taxable_gross - withheld_tax)

        # YTD gross tracks taxable wages used by annual tax reconciliation.
        person.ytd_gross_income += taxable_gross
        person.ytd_taxes_withheld += withheld_tax

        if self.record_ledgers:
            self.daily_income_records.append({
                'date': current_date,
                'person': person.name,
                'amount': gross,
                'pre_tax_deductions': total_pre_tax,
                'taxable_gross': taxable_gross,
                'taxes_withheld': withheld_tax,
                'net_deposit': net_pay,
                'filing_status': filing_status or person.filing_status,
                'tax_group': tax_group or person.name,
            })

        if checking:
            checking.deposit(net_pay)

    def _market_var_enabled(self):
        mv = self.market_variation or {}
        return bool(mv.get("enabled"))

    def _init_market_state(self):
        """Initialize current annualized market rates for (possibly varying) simulation."""
        mv = self.market_variation or {}
        if not self._market_var_enabled():
            self.market_momentum = {"inflation": 0.0, "hysa": 0.0, "stock": 0.0}
            return {
                "inflation": float(self.market.inflation_rate),
                "hysa": float(self.market.hysa_rate),
                "stock": float(self.market.stock_market_rate),
            }

        def start_rate(name, base):
            lo = float(mv.get(f"{name}_min", base))
            hi = float(mv.get(f"{name}_max", base))
            if hi < lo:
                lo, hi = hi, lo
            midpoint = (lo + hi) / 2.0
            # Start at configured base when inside range, else midpoint.
            rate = float(base)
            if rate < lo or rate > hi:
                rate = midpoint
            return min(hi, max(lo, rate))

        # Small initial momentum so paths can develop trends instead of pure jitter.
        self.market_momentum = {
            "inflation": self.rng.gauss(0.0, 0.0004),
            "hysa": self.rng.gauss(0.0, 0.0003),
            "stock": self.rng.gauss(0.0, 0.004),
        }
        return {
            "inflation": start_rate("inflation", self.market.inflation_rate),
            "hysa": start_rate("hysa", self.market.hysa_rate),
            "stock": start_rate("stock", self.market.stock_market_rate),
        }

    def _perturb_market_monthly(self, rates):
        """Apply a realistic monthly random walk with momentum/trend and soft bounds.

        Uses persistent momentum so rates can form regimes/trends (not just jitter
        around the midpoint), while mean reversion keeps them within user ranges.
        """
        mv = self.market_variation or {}
        out = dict(rates)
        momentum = getattr(self, "market_momentum", None) or {"inflation": 0.0, "hysa": 0.0, "stock": 0.0}
        specs = [
            # key, prefix, monthly_shock_sd, momentum_sd, momentum_decay, pull, max_jump
            ("inflation", "inflation", 0.0012, 0.00035, 0.82, 0.04, 0.006),
            ("hysa", "hysa", 0.0008, 0.00020, 0.88, 0.03, 0.004),
            ("stock", "stock", 0.018, 0.0045, 0.70, 0.02, 0.08),
        ]
        for key, prefix, shock_sd, mom_sd, mom_decay, pull_strength, max_jump in specs:
            base = float(getattr(self.market, f"{key}_rate" if key != "stock" else "stock_market_rate"))
            lo = float(mv.get(f"{prefix}_min", base))
            hi = float(mv.get(f"{prefix}_max", base))
            if hi < lo:
                lo, hi = hi, lo
            anchor = (lo + hi) / 2.0
            cur = float(out[key])

            # Persistent trend/momentum + monthly noise.
            prev_mom = float(momentum.get(key, 0.0))
            mom = (mom_decay * prev_mom) + self.rng.gauss(0.0, mom_sd)
            # Weak pull toward range anchor (allows trends, prevents runaway).
            pull = (anchor - cur) * pull_strength
            shock = self.rng.gauss(0.0, shock_sd)
            nxt = cur + pull + mom + shock

            # Limit unrealistic one-month jumps.
            nxt = max(cur - max_jump, min(cur + max_jump, nxt))

            # Soft boundary reflection to avoid flat-lining at edges.
            if nxt < lo:
                nxt = lo + (lo - nxt) * 0.35
                mom = abs(mom) * 0.4
            elif nxt > hi:
                nxt = hi - (nxt - hi) * 0.35
                mom = -abs(mom) * 0.4
            nxt = min(hi, max(lo, nxt))

            momentum[key] = mom
            out[key] = nxt

        self.market_momentum = momentum
        return out

    def _emergency_expense_for_day(self, inflation_factor):
        """Returns a nominal emergency expense amount for today (0.0 most days)."""
        cfg = self.emergency_expense or {}
        annual_prob = float(cfg.get("annual_probability", 0.0) or 0.0)
        amount = float(cfg.get("amount", 0.0) or 0.0)
        if annual_prob <= 0 or amount <= 0:
            return 0.0
        annual_prob = min(1.0, max(0.0, annual_prob))
        # Convert annual probability to daily probability.
        daily_prob = 1.0 - (1.0 - annual_prob) ** (1.0 / 365.25)
        if self.rng.random() < daily_prob:
            # Treat entered amount as today's-dollars and inflation-adjust.
            return amount * inflation_factor
        return 0.0

    def run_simulation(self):
        current_date = self.start_date
        self.pending_pre_tax_expenses = 0.0
        if self.verbose:
            print(f"Starting simulation for household '{self.household.name}' from {self.start_date.date()} to {self.end_date.date()}...")

        # Initialize per-account history series for plotting.
        # (Skip when disabled, e.g. Monte Carlo, to reduce memory.)
        if self.record_account_series:
            self.account_series = []
            for p_idx, person in enumerate(self.household.people):
                for a_idx, acc in enumerate(person.accounts):
                    self.account_series.append({
                        "key": f"{p_idx}:{a_idx}",
                        "person": person.name,
                        "account": acc.name,
                        "account_type": acc.account_type,
                        "values": []
                    })
        else:
            self.account_series = []

        # Build tax returns. A valid MFJ pair shares one combined return;
        # everyone else (including incomplete MFJ links) files individually.
        people_by_name = {p.name: p for p in self.household.people}
        tax_groups = []
        claimed = set()
        for person in self.household.people:
            if id(person) in claimed:
                continue
            group = [person]
            if person.is_married_filing_jointly and person.spouse_name:
                spouse = people_by_name.get(person.spouse_name)
                if (
                    spouse is not None
                    and spouse is not person
                    and spouse.is_married_filing_jointly
                    and spouse.spouse_name == person.name
                    and id(spouse) not in claimed
                ):
                    group.append(spouse)
                    claimed.add(id(spouse))
            claimed.add(id(person))
            tax_groups.append(group)

        def group_status(group):
            return "married_filing_jointly" if len(group) > 1 else "single"

        tax_group_of = {}
        for group in tax_groups:
            for member in group:
                tax_group_of[id(member)] = group

        rates = self._init_market_state()
        last_market_month = (current_date.year, current_date.month)

        # Cumulative inflation index for nominal scaling. This stays smooth when
        # inflation varies monthly (instead of re-compounding from a moving rate).
        inflation_index = 1.0
        base_inflation = float(self.market.inflation_rate)
        days_from_base_to_start = (self.start_date - datetime(self.base_year, 1, 1)).days
        real_deflator_index = (1 + base_inflation) ** (days_from_base_to_start / 365.25)

        def record_market_point(dt, current_rates):
            self.market_history_dates.append(dt)
            self.market_history_inflation.append(float(current_rates["inflation"]))
            self.market_history_hysa.append(float(current_rates["hysa"]))
            self.market_history_stock.append(float(current_rates["stock"]))

        # Record initial market conditions (and first month point).
        record_market_point(current_date, rates)

        while current_date <= self.end_date:
            years_elapsed = (current_date - self.start_date).days / 365.25
            days_since_sim_start = (current_date - self.start_date).days
            month_key = (current_date.year, current_date.month)
            if self._market_var_enabled() and month_key != last_market_month:
                rates = self._perturb_market_monthly(rates)
                last_market_month = month_key
                record_market_point(current_date, rates)

            inflation_rate = float(rates["inflation"])
            hysa_rate = float(rates["hysa"])
            stock_rate = float(rates["stock"])

            inflation_factor = inflation_index

            # Daily compound growth rates converted from annual rates
            daily_hysa_multiplier = (1 + hysa_rate) ** (1 / 365.25)
            daily_stock_multiplier = (1 + stock_rate) ** (1 / 365.25)
            daily_inflation_multiplier = (1 + inflation_rate) ** (1 / 365.25)

            # 1. Update ages, unlock eligible accounts, and apply daily investment growth.
            for person in self.household.people:
                person.age += 1 / 365.25
                person.unlock_eligible_accounts(current_date)
                for acc in person.accounts:
                    if acc.account_type in ("hyse", "hysa"):
                        acc.balance *= daily_hysa_multiplier
                    elif acc.account_type in ["401k", "roth_ira", "brokerage", "hsa"]:
                        acc.balance *= daily_stock_multiplier

            # Pre-tax expenses due today are queued for the next paycheck so they
            # reduce taxable wages before the net deposit reaches checking.
            self.pending_pre_tax_expenses += self._record_due_pre_tax_expenses(
                current_date, inflation_factor
            )

            is_payday = days_since_sim_start % 14 == 0
            payday_plan = {}
            if is_payday:
                # Withhold account contributions (401k, flagged accounts) from gross pay.
                for person in self.household.people:
                    gross = person.get_total_active_biweekly_gross(current_date, inflation_factor)
                    if gross <= 0:
                        continue
                    deductions, remaining = self._apply_pre_tax_account_deductions(
                        person, current_date, days_since_sim_start, inflation_factor, gross
                    )
                    payday_plan[person] = {
                        "gross": gross,
                        "account_deductions": deductions,
                        "remaining": remaining,
                    }

                # Split queued pre-tax expenses across available payroll capacity.
                total_capacity = sum(item["remaining"] for item in payday_plan.values())
                expense_withheld = min(self.pending_pre_tax_expenses, total_capacity)
                if total_capacity > 0:
                    for item in payday_plan.values():
                        item["expense_deduction"] = (
                            expense_withheld * item["remaining"] / total_capacity
                        )
                else:
                    for item in payday_plan.values():
                        item["expense_deduction"] = 0.0
                self.pending_pre_tax_expenses -= expense_withheld

                if expense_withheld > 0 and self.record_ledgers:
                    self.payroll_deduction_records.append({
                        "date": current_date,
                        "person": "Household",
                        "source": "Pre-tax expenses",
                        "kind": "pre_tax_expense",
                        "amount": expense_withheld,
                    })

            # Compute withholding per tax return. Joint returns combine both
            # spouses' taxable wages before applying joint brackets, then split
            # the withholding proportionally across their paychecks.
            withholding_by_person = {}
            for group in tax_groups:
                members = [p for p in group if p in payday_plan]
                if not members:
                    continue
                taxable_by_person = {}
                for member in members:
                    plan = payday_plan[member]
                    taxable_by_person[member] = max(
                        0.0,
                        plan["gross"]
                        - sum(item["amount"] for item in plan["account_deductions"])
                        - plan["expense_deduction"],
                    )
                group_taxable = sum(taxable_by_person.values())
                group_withheld = TaxCalculator.calculate_biweekly_withholding(
                    group_taxable, group[0].age, inflation_factor, group_status(group), self.tax_settings
                )
                for member in members:
                    share = (
                        taxable_by_person[member] / group_taxable
                        if group_taxable > 0 else 1.0 / len(members)
                    )
                    withholding_by_person[member] = group_withheld * share

            # 2. Process paychecks and post-tax contributions.
            for person in self.household.people:
                checking = person.get_checking_account()

                if is_payday and person in payday_plan:
                    plan = payday_plan[person]
                    group = tax_group_of[id(person)]
                    self._deposit_net_pay(
                        person,
                        current_date,
                        plan["gross"],
                        plan["account_deductions"],
                        plan["expense_deduction"],
                        inflation_factor,
                        withheld_tax=withholding_by_person.get(person),
                        filing_status=group_status(group),
                        tax_group=", ".join(member.name for member in group),
                    )

                # C. Post-tax automated account contributions from checking (only while earning active income)
                if person.get_total_active_biweekly_gross(current_date, inflation_factor) > 0 and checking:
                    for acc in person.accounts:
                        if acc.account_type == "checking" or acc.contribution_amount <= 0:
                            continue
                        # 401k and any is_pre_tax account are handled above as payroll deductions.
                        if getattr(acc, "is_pre_tax", False):
                            continue
                        if acc.contribution_frequency_days > 0 and (days_since_sim_start % acc.contribution_frequency_days == 0):
                            nominal_contrib = acc.contribution_amount * inflation_factor
                            actual_transfer = min(checking.balance, nominal_contrib)
                            if actual_transfer > 0:
                                checking.balance -= actual_transfer
                                acc.deposit(actual_transfer)

            # D. End-of-Year Tax Reconciliation (December 31st)
            if current_date.month == 12 and current_date.day == 31:
                for group in tax_groups:
                    group_gross = sum(p.ytd_gross_income for p in group)
                    group_withheld = sum(p.ytd_taxes_withheld for p in group)
                    if group_gross > 0 or group_withheld > 0:
                        actual_annual_tax = TaxCalculator.calculate_annual_taxes(
                            group_gross, group[0].age, inflation_factor, group_status(group), self.tax_settings
                        )
                        tax_difference = group_withheld - actual_annual_tax
                        for person in group:
                            share = (
                                person.ytd_gross_income / group_gross
                                if group_gross > 0 else 1.0 / len(group)
                            )
                            person_difference = tax_difference * share
                            checking = person.get_checking_account()
                            if person_difference > 0 and checking:
                                checking.deposit(person_difference)
                            elif person_difference < 0:
                                amount_owed = abs(person_difference)
                                unpaid = person.pay_amount(amount_owed)
                                if unpaid > 0:
                                    print(f"WARNING ({current_date.date()}): {person.name} could not pay full tax bill of ${amount_owed:,.2f}. Unpaid: ${unpaid:,.2f}")

                    for person in group:
                        person.ytd_gross_income = 0.0
                        person.ytd_taxes_withheld = 0.0

            # 2. Process expenses via the Household expense cascade and log daily
            if self.household.expense_manager:
                for exp in self.household.expense_manager.expenses:
                    if exp.get('is_pre_tax', False):
                        continue
                    if current_date < exp['start_date']:
                        continue
                    if exp['end_date'] is not None and current_date > exp['end_date']:
                        continue

                    days_since_start = (current_date - exp['start_date']).days

                    if days_since_start >= 0 and (days_since_start % exp['frequency_days'] == 0):
                        if exp['adjusts_with_inflation']:
                            nominal_value = exp['value'] * inflation_factor
                        else:
                            nominal_value = exp['value']
                        
                        paid_amt = self.household.process_expense(nominal_value)
                        
                        # Record daily expense entry
                        if self.record_ledgers:
                            self.daily_expense_records.append({
                                'date': current_date,
                                'expense_name': exp['name'],
                                'amount': paid_amt,
                                'is_pre_tax': False,
                            })

            # Random emergency expense (post-tax cash need). Probability is applied daily.
            emergency_amount = self._emergency_expense_for_day(inflation_factor)
            if emergency_amount > 0:
                paid_amt = self.household.process_expense(emergency_amount)
                if self.record_ledgers:
                    self.daily_expense_records.append({
                        'date': current_date,
                        'expense_name': 'Emergency Expense',
                        'amount': paid_amt,
                        'is_pre_tax': False,
                    })

            # 3. Record net worth stats (and optional per-account balances) for plotting.
            # For Monte Carlo we can sample monthly to drastically reduce memory.
            if self._should_record_history(current_date):
                liquid_nw = self.household.get_total_liquid_net_worth()
                total_nw = self.household.get_total_net_worth()
                deflator = real_deflator_index if real_deflator_index > 0 else 1.0

                self.history_dates.append(current_date)
                self.history_liquid_nw.append(liquid_nw / deflator)
                self.history_total_nw.append(total_nw / deflator)

                # Record each account balance (real 2026 dollars) only when requested.
                if self.record_account_series:
                    series_index = 0
                    for person in self.household.people:
                        for acc in person.accounts:
                            if series_index < len(self.account_series):
                                self.account_series[series_index]["values"].append(acc.balance / deflator)
                            series_index += 1

            current_date += timedelta(days=1)
            inflation_index *= daily_inflation_multiplier
            real_deflator_index *= daily_inflation_multiplier

        # Ensure final net worth point is captured for plotting (especially monthly mode).
        if not self.history_dates or self.history_dates[-1] != self.end_date:
            liquid_nw = self.household.get_total_liquid_net_worth()
            total_nw = self.household.get_total_net_worth()
            deflator = real_deflator_index if real_deflator_index > 0 else 1.0
            self.history_dates.append(self.end_date)
            self.history_liquid_nw.append(liquid_nw / deflator)
            self.history_total_nw.append(total_nw / deflator)
            if self.record_account_series and self.account_series:
                series_index = 0
                for person in self.household.people:
                    for acc in person.accounts:
                        if series_index < len(self.account_series):
                            self.account_series[series_index]["values"].append(acc.balance / deflator)
                        series_index += 1

        # Ensure final market point is captured for plotting.
        if not self.market_history_dates or self.market_history_dates[-1] != self.end_date:
            record_market_point(self.end_date, rates)

        if self.verbose:
            print("Simulation completed successfully!")

    def plot_net_worth(self, range_start: str = None, range_end: str = None):
        """Generates a matplotlib line chart tracking Household Liquid vs Total Net Worth over time"""
        if not self.history_dates:
            print("No history data to plot. Run simulation first.")
            return

        start_dt = datetime.strptime(range_start, "%Y-%m-%d") if range_start else self.start_date
        end_dt = datetime.strptime(range_end, "%Y-%m-%d") if range_end else self.end_date

        dates = []
        liquid = []
        total = []
        for d, l, t in zip(self.history_dates, self.history_liquid_nw, self.history_total_nw):
            if start_dt <= d <= end_dt:
                dates.append(d)
                liquid.append(l)
                total.append(t)

        if not dates:
            print(f"No net worth data found between {start_dt.date()} and {end_dt.date()}.")
            return

        plt.figure(figsize=(10, 6))
        plt.plot(dates, total, label='Household Total Net Worth', color='forestgreen', linewidth=2)
        plt.plot(dates, liquid, label='Household Liquid Net Worth', color='dodgerblue', linewidth=2, linestyle='--')

        plt.title(
            f'Household Net Worth Over Time (Real 2026 Dollars)\n({start_dt.date()} to {end_dt.date()})',
            fontsize=14,
            fontweight='bold'
        )
        plt.xlabel('Date', fontsize=12)
        plt.ylabel('Amount ($)', fontsize=12)
        plt.legend(fontsize=12)
        plt.grid(True, linestyle=':', alpha=0.6)
        plt.tight_layout()
        plt.show()

    def plot_expenses_over_time(self, range_start: str = None, range_end: str = None, frequency: str = "daily"):
        """
        Plots expense amounts over time together with two income series:
        "Net Deposits to Checking" (only cash actually deposited by payroll,
        spread evenly over each pay period) and "Annualized Pre-Tax Income"
        (gross pay normalized by the pay frequency, not averaged over the
        selected range). All amounts are real 2026 dollars.
        """
        expenses = self.household.expense_manager.expenses if self.household.expense_manager else []
        if not expenses and not self.daily_income_records:
            print("No expenses or income to plot.")
            return

        freq = str(frequency or "daily").strip().lower()
        if freq not in {"daily", "weekly", "monthly", "yearly"}:
            print(f"Invalid frequency '{frequency}'. Use daily, weekly, monthly, or yearly.")
            return

        start_dt = datetime.strptime(range_start, "%Y-%m-%d") if range_start else self.start_date
        end_dt = datetime.strptime(range_end, "%Y-%m-%d") if range_end else self.end_date
        if end_dt < start_dt:
            print("Invalid range: end date is before start date.")
            return

        def bucket_start(dt):
            if freq == "daily":
                return datetime(dt.year, dt.month, dt.day)
            if freq == "weekly":
                # Week starting Monday
                d = datetime(dt.year, dt.month, dt.day)
                return d - timedelta(days=d.weekday())
            if freq == "monthly":
                return datetime(dt.year, dt.month, 1)
            # yearly
            return datetime(dt.year, 1, 1)

        # Build ordered buckets
        bucket_labels = []
        seen = set()
        cur = start_dt
        while cur <= end_dt:
            b = bucket_start(cur)
            if b not in seen:
                seen.add(b)
                bucket_labels.append(b)
            cur += timedelta(days=1)
        if not bucket_labels:
            print(f"No dates found between {start_dt.date()} and {end_dt.date()}.")
            return

        bucket_index = {b: idx for idx, b in enumerate(bucket_labels)}

        # Normalize buckets to an average-length bucket so 28-day months and
        # 31-day months don't make the lines jump. This preserves totals.
        bucket_days = {b: 0 for b in bucket_labels}
        cur = start_dt
        while cur <= end_dt:
            bucket_days[bucket_start(cur)] += 1
            cur += timedelta(days=1)
        range_days = sum(bucket_days.values())
        avg_bucket_days = range_days / len(bucket_labels)
        bucket_norm = {
            b: avg_bucket_days / days if days else 1.0
            for b, days in bucket_days.items()
        }

        # --- Income series -------------------------------------------------
        # Net deposits: only cash that actually hit checking, spread evenly
        # over its pay period so bucket totals don't jump between 2 and 3
        # paychecks per month.
        net_deposit_y = [0.0 for _ in bucket_labels]
        annualized_pretax_y = [0.0 for _ in bucket_labels]

        income_records = []
        for rec in self.daily_income_records:
            rec_date = self._as_datetime(rec.get('date'))
            if start_dt <= rec_date <= end_dt:
                income_records.append((rec_date, rec))

        # Infer pay frequency from observed payday spacing. The engine uses
        # biweekly pay, so 14 days is the fallback when spacing is unavailable.
        pay_dates = sorted({d for d, _ in income_records})
        pay_gaps = [(b - a).days for a, b in zip(pay_dates, pay_dates[1:]) if (b - a).days > 0]
        pay_period_days = 14
        if pay_gaps:
            gap_counts = {}
            for gap in pay_gaps:
                gap_counts[gap] = gap_counts.get(gap, 0) + 1
            pay_period_days = max(gap_counts.items(), key=lambda item: (item[1], -item[0]))[0]

        def real_value(value, when):
            years_from_base = (when - datetime(self.base_year, 1, 1)).days / 365.25
            deflator = (1 + self.market.inflation_rate) ** max(0, years_from_base)
            return float(value or 0.0) / deflator

        # Daily rates are collected by date so overlapping pay periods (for
        # example, multiple earners) add together instead of double-counting.
        net_deposit_rate_by_date = {}
        pretax_rate_by_date = {}
        actual_net_total = 0.0
        for rec_date, rec in income_records:
            net_deposit = rec.get('net_deposit')
            if net_deposit is None:
                net_deposit = rec.get('amount', 0.0)
            actual_net_total += real_value(net_deposit, rec_date)

            # Spread both income lines across the pay period. This keeps the
            # exact cash/tax math but removes 2-vs-3-paycheck bucket spikes.
            daily_net_rate = real_value(net_deposit, rec_date) / pay_period_days

            # Annualized pre-tax income: gross paycheck × pay periods per year.
            # The engine pays biweekly (26 periods/year), so a $115,000 salary
            # annualizes back to $115,000 instead of being averaged over the
            # selected range or across multiple years.
            periods_per_year = 26.0 if pay_period_days == 14 else 365.0 / pay_period_days
            days_in_year = (
                datetime(rec_date.year + 1, 1, 1) - datetime(rec_date.year, 1, 1)
            ).days
            annualized_gross = real_value(rec.get('amount', 0.0), rec_date) * periods_per_year
            daily_pretax_rate = annualized_gross / days_in_year

            day = rec_date
            period_end = rec_date + timedelta(days=pay_period_days)
            while day < period_end:
                if start_dt <= day <= end_dt:
                    net_deposit_rate_by_date[day] = (
                        net_deposit_rate_by_date.get(day, 0.0) + daily_net_rate
                    )
                    pretax_rate_by_date[day] = pretax_rate_by_date.get(day, 0.0) + daily_pretax_rate
                day += timedelta(days=1)

        for day, rate in net_deposit_rate_by_date.items():
            net_deposit_y[bucket_index[bucket_start(day)]] += rate
        for day, rate in pretax_rate_by_date.items():
            annualized_pretax_y[bucket_index[bucket_start(day)]] += rate

        # A pay period that runs past end_dt loses its tail when clipped.
        # Rescale the smoothed net series so it still totals the cash that
        # actually hit checking inside the range.
        smoothed_net_total = sum(net_deposit_y)
        if smoothed_net_total > 0 and actual_net_total > 0:
            net_scale = actual_net_total / smoothed_net_total
            net_deposit_y = [value * net_scale for value in net_deposit_y]

        # Aggregate daily-normalized expense amounts per bucket
        series = {exp.get('name', 'Unnamed Expense'): {b: 0.0 for b in bucket_labels} for exp in expenses}

        cur = start_dt
        while cur <= end_dt:
            years_elapsed = (cur - self.start_date).days / 365.25
            inflation_factor = (1 + self.market.inflation_rate) ** years_elapsed
            years_from_base = (cur - datetime(self.base_year, 1, 1)).days / 365.25
            deflator = (1 + self.market.inflation_rate) ** max(0, years_from_base)
            b = bucket_start(cur)

            for exp in expenses:
                exp_start = exp.get('start_date')
                exp_end = exp.get('end_date')
                # Normalize pandas Timestamp to datetime for comparisons
                if hasattr(exp_start, 'to_pydatetime'):
                    exp_start_cmp = exp_start.to_pydatetime()
                else:
                    exp_start_cmp = exp_start
                if hasattr(exp_end, 'to_pydatetime'):
                    exp_end_cmp = exp_end.to_pydatetime()
                else:
                    exp_end_cmp = exp_end

                if exp_start_cmp is not None and cur < exp_start_cmp:
                    continue
                if exp_end_cmp is not None and cur > exp_end_cmp:
                    continue

                freq_days = int(exp.get('frequency_days', 30) or 30)
                if freq_days <= 0:
                    freq_days = 30

                base_value = float(exp.get('value', 0.0) or 0.0)
                nominal_value = (base_value * inflation_factor) if exp.get('adjusts_with_inflation', True) else base_value
                daily_amount = (nominal_value / deflator) / freq_days

                name = exp.get('name', 'Unnamed Expense')
                if name not in series:
                    series[name] = {x: 0.0 for x in bucket_labels}
                if b not in series[name]:
                    series[name][b] = 0.0
                series[name][b] += daily_amount

            cur += timedelta(days=1)

        # Plot
        fig, ax = plt.subplots(figsize=(14, 8))
        names = list(series.keys())
        cmap = plt.get_cmap('tab20' if len(names) <= 20 else 'hsv')
        colors = [cmap(i / (len(names) - 1)) if len(names) > 1 else cmap(0.0) for i in range(len(names))]

        def normalized(values):
            """Convert each bucket to an average-length bucket."""
            return [value * bucket_norm[b] for value, b in zip(values, bucket_labels)]

        has_data = False
        total_y = [0.0 for _ in bucket_labels]
        for i, name in enumerate(names):
            y = normalized([series[name].get(b, 0.0) for b in bucket_labels])
            if any(v != 0 for v in y):
                has_data = True
            for idx, val in enumerate(y):
                total_y[idx] += val
            ax.plot(bucket_labels, y, label=name, color=colors[i], linewidth=1.8)

        net_plot_y = normalized(net_deposit_y)
        pretax_plot_y = normalized(annualized_pretax_y)
        has_income_data = (
            any(v > 0 for v in net_plot_y)
            or any(v > 0 for v in pretax_plot_y)
        )
        if not has_data and not has_income_data:
            print(f"No expense or income data found between {start_dt.date()} and {end_dt.date()}.")
            plt.close(fig)
            return

        # Total/reference lines
        ax.plot(bucket_labels, total_y, label='Total Expenses', color='black', linewidth=2.6, linestyle='--')
        ax.plot(
            bucket_labels, net_plot_y,
            label='Net Deposits to Checking', color='darkorange', linewidth=2.6, linestyle='-.'
        )
        ax.plot(
            bucket_labels, pretax_plot_y,
            label='Annualized Pre-Tax Income', color='royalblue', linewidth=2.2, linestyle=':'
        )

        freq_label = freq.capitalize()
        ax.set_title(
            f'Income & Expenses Over Time ({freq_label}, Daily-Rate Normalized, Real 2026 Dollars)\n({start_dt.date()} to {end_dt.date()})',
            fontsize=14,
            fontweight='bold'
        )
        ax.set_xlabel('Date', fontsize=12)
        ylabel = {
            "daily": "Amount per Day (2026 $)",
            "weekly": "Amount per Week (2026 $)",
            "monthly": "Amount per Month (2026 $)",
            "yearly": "Amount per Year (2026 $)",
        }.get(freq, "Amount (2026 $)")
        ax.set_ylabel(ylabel, fontsize=12)
        ax.grid(True, linestyle=':', alpha=0.6)

        # Keep legend inside the plot area and make room for it
        n_legend = len(names) + 3  # + expenses, net deposits, annualized pre-tax
        ncols = 1 if n_legend <= 10 else 2 if n_legend <= 22 else 3
        legend_font = 9 if n_legend <= 18 else 8
        ax.legend(
            loc='upper left',
            bbox_to_anchor=(1.01, 1.0),
            borderaxespad=0.0,
            fontsize=legend_font,
            ncol=ncols,
            framealpha=0.9,
        )
        fig.tight_layout()
        fig.subplots_adjust(right=0.78 if ncols == 1 else 0.72 if ncols == 2 else 0.66)

        # Open full screen (backend-dependent; fallback is safe)
        try:
            manager = plt.get_current_fig_manager()
            if hasattr(manager, "window"):
                if hasattr(manager.window, "state"):
                    manager.window.state("zoomed")  # TkAgg on Windows
                elif hasattr(manager.window, "showMaximized"):
                    manager.window.showMaximized()
        except Exception:
            pass

        plt.show()

    def plot_income_vs_expenses_bar(self, range_start: str = None, range_end: str = None):
        """
        Generates a cumulative stacked bar chart comparing post-tax household
        income (net deposits to checking, stacked by person) against expenses
        (stacked by expense label) within a specified date range.
        Format: 'YYYY-MM-DD'
        """
        start_dt = datetime.strptime(range_start, "%Y-%m-%d") if range_start else self.start_date
        end_dt = datetime.strptime(range_end, "%Y-%m-%d") if range_end else self.end_date

        income_filtered = {}
        for rec in self.daily_income_records:
            rec_date = rec['date']
            if start_dt <= rec_date <= end_dt:
                p_name = rec['person']
                years_from_base = (rec_date - datetime(self.base_year, 1, 1)).days / 365.25
                deflator = (1 + self.market.inflation_rate) ** max(0, years_from_base)
                # Use the cash that actually reached checking after pre-tax
                # deductions and payroll taxes, not gross wages.
                post_tax_income = rec.get('net_deposit')
                if post_tax_income is None:
                    post_tax_income = rec.get('amount', 0.0)
                income_filtered[p_name] = (
                    income_filtered.get(p_name, 0.0) + (float(post_tax_income) / deflator)
                )

        expense_filtered = {}
        for rec in self.daily_expense_records:
            rec_date = rec['date']
            if start_dt <= rec_date <= end_dt:
                e_name = rec['expense_name']
                years_from_base = (rec_date - datetime(self.base_year, 1, 1)).days / 365.25
                deflator = (1 + self.market.inflation_rate) ** max(0, years_from_base)
                expense_filtered[e_name] = expense_filtered.get(e_name, 0.0) + (rec['amount'] / deflator)

        if not income_filtered and not expense_filtered:
            print(f"No income or expense data found between {start_dt.date()} and {end_dt.date()}.")
            return

        # Assign a unique color to every segment across both bars
        total_segments = len(income_filtered) + len(expense_filtered)
        cmap = plt.get_cmap('tab20' if total_segments <= 20 else 'hsv')
        if total_segments <= 1:
            colors = [cmap(0.0)]
        else:
            colors = [cmap(i / (total_segments - 1)) for i in range(total_segments)]
        color_idx = 0

        fig, ax = plt.subplots(figsize=(12, 7))

        # Bar 1: Post-tax household income (stacked by person)
        bottom_income = 0.0
        for person_name, total_income in income_filtered.items():
            ax.bar(
                'Post-Tax Income',
                total_income,
                bottom=bottom_income,
                label=f'Post-Tax Income: {person_name}',
                color=colors[color_idx % len(colors)],
            )
            bottom_income += total_income
            color_idx += 1

        # Bar 2: Household Expenses (stacked by expense name)
        bottom_expense = 0.0
        for exp_name, total_cost in expense_filtered.items():
            ax.bar(
                'Household Expenses',
                total_cost,
                bottom=bottom_expense,
                label=f'Expense: {exp_name}',
                color=colors[color_idx % len(colors)],
            )
            bottom_expense += total_cost
            color_idx += 1

        title_str = f'Cumulative Post-Tax Income vs. Expenses (Real 2026 Dollars)\n({start_dt.date()} to {end_dt.date()})'
        ax.set_title(title_str, fontsize=14, fontweight='bold')
        ax.set_ylabel('Amount (2026 $)', fontsize=12)
        n_legend = len(income_filtered) + len(expense_filtered)
        ncols = 1 if n_legend <= 12 else 2 if n_legend <= 24 else 3
        ax.legend(
            loc='upper left',
            bbox_to_anchor=(1.01, 1.0),
            borderaxespad=0.0,
            fontsize=9 if n_legend <= 20 else 8,
            ncol=ncols,
            framealpha=0.9,
        )
        ax.grid(True, axis='y', linestyle=':', alpha=0.6)
        fig.tight_layout()
        fig.subplots_adjust(right=0.78 if ncols == 1 else 0.72 if ncols == 2 else 0.66)
        try:
            manager = plt.get_current_fig_manager()
            if hasattr(manager, "window"):
                if hasattr(manager.window, "state"):
                    manager.window.state("zoomed")
                elif hasattr(manager.window, "showMaximized"):
                    manager.window.showMaximized()
        except Exception:
            pass
        plt.show()


# --- 9. EXAMPLE DRIVER SCRIPT ---
if __name__ == "__main__":
    my_household = Household(name="Smith Family")
    
    # Define Market economic indicators
    market_conditions = Market(inflation_rate=0.03, hysa_rate=0.045, stock_market_rate=0.08)

    # Person with sequential / multiple IncomeSources
    alice = Person(name="Nicole", age=26, retirement_date="2032-11-14")
    alice.add_income_source(IncomeSource(name="Job 1 (Associate)", annual_income=95000.0, start_date="2026-11-14", end_date="2028-5-14"))
    alice.add_income_source(IncomeSource(name="Job 2 (Director)", annual_income=57000.0, start_date="2028-5-15", end_date="2032-11-14"))

    alice.add_account(Account("Main Checking", "checking", 5000.0, is_liquid=True))
    alice.add_account(Account("High-Yield Savings", "hysa", 75000.0, is_liquid=True, contribution_amount=250.0, contribution_frequency_days=14))
    alice.add_account(Account("Roth IRA", "roth_ira", 10000.0, is_liquid=False, contribution_amount=250.0, contribution_frequency_days=14))
    alice.add_account(Account("Work 401(k)", "401k", 160.0, is_liquid=False, contribution_amount=292.0, contribution_frequency_days=14, employer_match_pct=6.00))
    alice.add_account(Account("Personal Brokerage", "brokerage", 20000.0, is_liquid=True, contribution_amount=200.0, contribution_frequency_days=14))

    bob = Person(name="Hazen", age=32, retirement_date="2050-11-14")
    bob.add_income_source(IncomeSource(name="Bob's Salary", annual_income=115000.0, start_date="2026-11-14", end_date="2050-11-14"))

    bob.add_account(Account("Bob Checking", "checking", 2000.0, is_liquid=True))
    bob.add_account(Account("Bob Savings", "hysa", 10000.0, is_liquid=True, contribution_amount=300.0, contribution_frequency_days=14))
    bob.add_account(Account("Bob 401(k)", "401k", 25000.0, is_liquid=False, contribution_amount=350.0, contribution_frequency_days=14, employer_match_pct=6.00))

    my_household.add_person(alice)
    my_household.add_person(bob)

    expense_manager = ExpenseManager('expenses.xlsx')
    my_household.set_expense_manager(expense_manager)

    scenario = Scenario(household=my_household, start_date="2026-11-14", end_date="2100-01-01", market=market_conditions)
    scenario.run_simulation()
    
    # 1. Plot Net Worth Over Time
    scenario.plot_net_worth()
    
    # 2. Plot Cumulative Income vs Expenses for a Custom Date Range (e.g., Year 2027)
    scenario.plot_income_vs_expenses_bar(range_start="2027-01-01", range_end="2027-12-31")