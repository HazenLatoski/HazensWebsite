"""
Tkinter GUI for the Household Financial Simulator.

Features:
- Create/edit simulation (scenario) settings and market assumptions
- Add/edit/delete people, income sources, and accounts
- Add/edit/delete expenses; load/save expenses from Excel
- Run simulation and view summary results
- Plot net worth and income-vs-expenses charts
- Save/load full simulation configurations as JSON
"""

import json
import os
import traceback
import tkinter as tk
from tkinter import ttk, messagebox, filedialog
from datetime import datetime
import random
import math
import io
import contextlib

import pandas as pd
import matplotlib.pyplot as plt

from FinanceSimulator import (
    Market,
    Account,
    IncomeSource,
    Person,
    Household,
    ExpenseManager,
    Scenario,
    default_tax_settings,
    normalize_tax_settings,
)


APP_TITLE = "Household Financial Simulator"


def parse_float(value, field_name, default=None, allow_blank=False):
    text = str(value).strip()
    if text == "":
        if allow_blank:
            return default
        raise ValueError(f"{field_name} is required.")
    try:
        return float(text)
    except ValueError as exc:
        raise ValueError(f"{field_name} must be a number.") from exc


def parse_int(value, field_name, default=None, allow_blank=False):
    text = str(value).strip()
    if text == "":
        if allow_blank:
            return default
        raise ValueError(f"{field_name} is required.")
    try:
        return int(float(text))
    except ValueError as exc:
        raise ValueError(f"{field_name} must be an integer.") from exc


def parse_date_str(value, field_name, allow_blank=False):
    text = str(value).strip()
    if text == "":
        if allow_blank:
            return None
        raise ValueError(f"{field_name} is required.")
    # Accept common formats; normalize to YYYY-MM-DD
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%m/%d/%Y", "%Y %m %d"):
        try:
            return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    # Try pandas as a fallback (handles Excel-like strings)
    try:
        dt = pd.to_datetime(text, errors="raise")
        if pd.isna(dt):
            raise ValueError
        return dt.strftime("%Y-%m-%d")
    except Exception as exc:
        raise ValueError(f"{field_name} must be a valid date (YYYY-MM-DD).") from exc


def fmt_money(value):
    try:
        return f"${float(value):,.2f}"
    except Exception:
        return str(value)


def normalize_filing_status(value):
    text = str(value or "single").strip().lower()
    if text in {"married_filing_jointly", "married", "mfj", "joint", "married filing jointly"}:
        return "married_filing_jointly"
    return "single"


class SimpleDialog(tk.Toplevel):
    """Base dialog that supports OK/Cancel and returns self.result."""

    def __init__(self, parent, title):
        super().__init__(parent)
        self.title(title)
        self.resizable(False, False)
        self.transient(parent)
        self.grab_set()
        self.result = None
        self.body = ttk.Frame(self, padding=12)
        self.body.grid(row=0, column=0, sticky="nsew")
        self.btns = ttk.Frame(self, padding=(12, 0, 12, 12))
        self.btns.grid(row=1, column=0, sticky="ew")
        self.protocol("WM_DELETE_WINDOW", self.on_cancel)

    def add_ok_cancel(self, ok_text="OK"):
        ttk.Button(self.btns, text=ok_text, command=self.on_ok).pack(side="right", padx=(6, 0))
        ttk.Button(self.btns, text="Cancel", command=self.on_cancel).pack(side="right")

    def on_ok(self):
        self.destroy()

    def on_cancel(self):
        self.result = None
        self.destroy()

    def show(self):
        self.wait_window(self)
        return self.result


class PersonDialog(SimpleDialog):
    STATUS_SINGLE = "single"
    STATUS_JOINT = "married_filing_jointly"
    STATUS_LABELS = {
        STATUS_SINGLE: "Single",
        STATUS_JOINT: "Married Filing Jointly",
    }

    def __init__(self, parent, title, person=None, other_people=None):
        super().__init__(parent, title)
        self.person = person or {}
        self.other_names = [
            str(name).strip() for name in (other_people or []) if str(name).strip()
        ]

        ttk.Label(self.body, text="Name:").grid(row=0, column=0, sticky="w", pady=4)
        ttk.Label(self.body, text="Age:").grid(row=1, column=0, sticky="w", pady=4)
        ttk.Label(self.body, text="Retirement date (YYYY-MM-DD, optional):").grid(row=2, column=0, sticky="w", pady=4)
        ttk.Label(self.body, text="Filing status:").grid(row=3, column=0, sticky="w", pady=4)
        ttk.Label(self.body, text="Spouse (joint filing only):").grid(row=4, column=0, sticky="w", pady=4)

        self.name_var = tk.StringVar(value=self.person.get("name", ""))
        self.age_var = tk.StringVar(value=str(self.person.get("age", "")))
        self.ret_var = tk.StringVar(value=self.person.get("retirement_date", "") or "")

        status = normalize_filing_status(self.person.get("filing_status"))
        self.status_var = tk.StringVar(value=self.STATUS_LABELS[status])
        spouse = str(self.person.get("spouse_name", "") or "").strip()
        self.spouse_var = tk.StringVar(value=spouse)

        ttk.Entry(self.body, textvariable=self.name_var, width=32).grid(row=0, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.age_var, width=32).grid(row=1, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.ret_var, width=32).grid(row=2, column=1, pady=4, sticky="ew")

        status_values = [self.STATUS_LABELS[self.STATUS_SINGLE], self.STATUS_LABELS[self.STATUS_JOINT]]
        status_combo = ttk.Combobox(
            self.body, textvariable=self.status_var, values=status_values,
            state="readonly", width=30,
        )
        status_combo.grid(row=3, column=1, pady=4, sticky="ew")

        spouse_values = list(self.other_names)
        if spouse and spouse not in spouse_values:
            spouse_values.append(spouse)
        self.spouse_combo = ttk.Combobox(
            self.body, textvariable=self.spouse_var, values=spouse_values,
            state="readonly", width=30,
        )
        self.spouse_combo.grid(row=4, column=1, pady=4, sticky="ew")

        status_combo.bind("<<ComboboxSelected>>", lambda _event: self._refresh_spouse_state())
        self._refresh_spouse_state()
        ttk.Label(
            self.body,
            text="Joint filers are taxed together on combined income. Select the other person.",
            wraplength=380, justify="left",
        ).grid(row=5, column=0, columnspan=2, sticky="w", pady=(2, 4))
        self.body.columnconfigure(1, weight=1)
        self.add_ok_cancel()

    def _is_joint(self):
        return (
            self.status_var.get().strip().lower()
            == self.STATUS_LABELS[self.STATUS_JOINT].lower()
        )

    def _refresh_spouse_state(self):
        if self._is_joint():
            self.spouse_combo.configure(state="readonly")
        else:
            self.spouse_var.set("")
            self.spouse_combo.configure(state="disabled")

    def on_ok(self):
        try:
            name = self.name_var.get().strip()
            if not name:
                raise ValueError("Name is required.")
            age = parse_float(self.age_var.get(), "Age")
            if age < 0:
                raise ValueError("Age must be >= 0.")
            retirement_date = parse_date_str(self.ret_var.get(), "Retirement date", allow_blank=True)
            status = self.STATUS_JOINT if self._is_joint() else self.STATUS_SINGLE
            spouse_name = self.spouse_var.get().strip() if status == self.STATUS_JOINT else None
            if status == self.STATUS_JOINT and not spouse_name:
                raise ValueError("Select the other person for Married Filing Jointly.")
            self.result = {
                "name": name,
                "age": age,
                "retirement_date": retirement_date,
                "filing_status": status,
                "spouse_name": spouse_name,
                # preserve nested lists when editing
                "income_sources": list(self.person.get("income_sources", [])),
                "accounts": list(self.person.get("accounts", [])),
            }
            self.destroy()
        except ValueError as e:
            messagebox.showerror("Invalid input", str(e), parent=self)


class IncomeDialog(SimpleDialog):
    def __init__(self, parent, title, income=None):
        super().__init__(parent, title)
        self.income = income or {}
        labels = [
            "Name:",
            "Annual income ($):",
            "Start date (YYYY-MM-DD):",
            "End date (YYYY-MM-DD, optional):",
        ]
        for i, text in enumerate(labels):
            ttk.Label(self.body, text=text).grid(row=i, column=0, sticky="w", pady=4)

        self.name_var = tk.StringVar(value=self.income.get("name", ""))
        self.annual_var = tk.StringVar(value=str(self.income.get("annual_income", "")))
        self.start_var = tk.StringVar(value=self.income.get("start_date", ""))
        self.end_var = tk.StringVar(value=self.income.get("end_date", "") or "")

        ttk.Entry(self.body, textvariable=self.name_var, width=32).grid(row=0, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.annual_var, width=32).grid(row=1, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.start_var, width=32).grid(row=2, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.end_var, width=32).grid(row=3, column=1, pady=4, sticky="ew")
        self.body.columnconfigure(1, weight=1)
        self.add_ok_cancel()

    def on_ok(self):
        try:
            name = self.name_var.get().strip()
            if not name:
                raise ValueError("Name is required.")
            annual_income = parse_float(self.annual_var.get(), "Annual income")
            if annual_income < 0:
                raise ValueError("Annual income must be >= 0.")
            start_date = parse_date_str(self.start_var.get(), "Start date")
            end_date = parse_date_str(self.end_var.get(), "End date", allow_blank=True)
            self.result = {
                "name": name,
                "annual_income": annual_income,
                "start_date": start_date,
                "end_date": end_date,
            }
            self.destroy()
        except ValueError as e:
            messagebox.showerror("Invalid input", str(e), parent=self)


class AccountDialog(SimpleDialog):
    ACCOUNT_TYPES = ["checking", "hysa", "hsa", "roth_ira", "401k", "brokerage"]

    def __init__(self, parent, title, account=None):
        super().__init__(parent, title)
        self.account = account or {}
        labels = [
            "Name:",
            "Type:",
            "Balance ($):",
            "Is liquid:",
            "Contribution amount ($):",
            "Contribution frequency (days):",
            "Employer match % (401k only, e.g. 0.5 for 50%):",
        ]
        for i, text in enumerate(labels):
            ttk.Label(self.body, text=text).grid(row=i, column=0, sticky="w", pady=4)

        self.name_var = tk.StringVar(value=self.account.get("name", ""))
        self.type_var = tk.StringVar(value=self.account.get("account_type", "checking"))
        self.balance_var = tk.StringVar(value=str(self.account.get("balance", "")))
        self.liquid_var = tk.BooleanVar(value=bool(self.account.get("is_liquid", True)))
        self.contrib_var = tk.StringVar(value=str(self.account.get("contribution_amount", 0.0)))
        self.freq_var = tk.StringVar(value=str(self.account.get("contribution_frequency_days", 14)))
        self.match_var = tk.StringVar(value=str(self.account.get("employer_match_pct", 0.0)))
        default_pre_tax = bool(self.account.get("is_pre_tax", self.account.get("account_type") == "401k"))
        self.pre_tax_var = tk.BooleanVar(value=default_pre_tax)

        ttk.Entry(self.body, textvariable=self.name_var, width=34).grid(row=0, column=1, pady=4, sticky="ew")
        ttk.Combobox(self.body, textvariable=self.type_var, values=self.ACCOUNT_TYPES, state="readonly", width=32).grid(row=1, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.balance_var, width=34).grid(row=2, column=1, pady=4, sticky="ew")
        ttk.Checkbutton(self.body, variable=self.liquid_var).grid(row=3, column=1, pady=4, sticky="w")
        ttk.Entry(self.body, textvariable=self.contrib_var, width=34).grid(row=4, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.freq_var, width=34).grid(row=5, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.match_var, width=34).grid(row=6, column=1, pady=4, sticky="ew")
        ttk.Label(self.body, text="Pre-tax (payroll deduction before tax):").grid(row=7, column=0, sticky="w", pady=4)
        ttk.Checkbutton(self.body, variable=self.pre_tax_var).grid(row=7, column=1, pady=4, sticky="w")
        ttk.Label(self.body, text="401(k) is always pre-tax; other accounts can also be flagged pre-tax.", wraplength=360, justify="left").grid(row=8, column=0, columnspan=2, sticky="w", pady=(0, 4))
        self.body.columnconfigure(1, weight=1)
        self.add_ok_cancel()

    def on_ok(self):
        try:
            name = self.name_var.get().strip()
            if not name:
                raise ValueError("Name is required.")
            account_type = self.type_var.get().strip()
            if account_type not in self.ACCOUNT_TYPES:
                raise ValueError("Account type is invalid.")
            balance = parse_float(self.balance_var.get(), "Balance")
            contrib = parse_float(self.contrib_var.get(), "Contribution amount")
            freq = parse_int(self.freq_var.get(), "Contribution frequency (days)")
            match_pct = parse_float(self.match_var.get(), "Employer match %")
            if freq < 0:
                raise ValueError("Contribution frequency must be >= 0.")
            if contrib < 0 or match_pct < 0:
                raise ValueError("Contribution and match values must be >= 0.")
            # Helpful default: checking accounts usually not contribution targets
            self.result = {
                "name": name,
                "account_type": account_type,
                "balance": balance,
                "is_liquid": bool(self.liquid_var.get()),
                "contribution_amount": contrib,
                "contribution_frequency_days": freq,
                "employer_match_pct": match_pct if account_type == "401k" else 0.0,
                "is_pre_tax": bool(self.pre_tax_var.get() or account_type == "401k"),
            }
            self.destroy()
        except ValueError as e:
            messagebox.showerror("Invalid input", str(e), parent=self)


class ExpenseDialog(SimpleDialog):
    def __init__(self, parent, title, expense=None):
        super().__init__(parent, title)
        self.expense = expense or {}
        labels = [
            "Name:",
            "Value ($):",
            "Start date (YYYY-MM-DD):",
            "End date (YYYY-MM-DD, optional):",
            "Frequency (days):",
            "Adjusts with inflation:",
        ]
        for i, text in enumerate(labels):
            ttk.Label(self.body, text=text).grid(row=i, column=0, sticky="w", pady=4)

        self.name_var = tk.StringVar(value=self.expense.get("name", ""))
        self.value_var = tk.StringVar(value=str(self.expense.get("value", "")))
        self.start_var = tk.StringVar(value=self.expense.get("start_date", ""))
        self.end_var = tk.StringVar(value=self.expense.get("end_date", "") or "")
        self.freq_var = tk.StringVar(value=str(self.expense.get("frequency_days", 30)))
        self.infl_var = tk.BooleanVar(value=bool(self.expense.get("adjusts_with_inflation", True)))
        self.pre_tax_var = tk.BooleanVar(value=bool(self.expense.get("is_pre_tax", False)))

        ttk.Entry(self.body, textvariable=self.name_var, width=34).grid(row=0, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.value_var, width=34).grid(row=1, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.start_var, width=34).grid(row=2, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.end_var, width=34).grid(row=3, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.freq_var, width=34).grid(row=4, column=1, pady=4, sticky="ew")
        ttk.Checkbutton(self.body, variable=self.infl_var).grid(row=5, column=1, pady=4, sticky="w")
        ttk.Checkbutton(self.body, text="Pre-tax (paid from payroll before tax)", variable=self.pre_tax_var).grid(row=6, column=0, columnspan=2, sticky="w", pady=4)
        self.body.columnconfigure(1, weight=1)
        self.add_ok_cancel()

    def on_ok(self):
        try:
            name = self.name_var.get().strip()
            if not name:
                raise ValueError("Name is required.")
            value = parse_float(self.value_var.get(), "Value")
            start_date = parse_date_str(self.start_var.get(), "Start date")
            end_date = parse_date_str(self.end_var.get(), "End date", allow_blank=True)
            freq = parse_int(self.freq_var.get(), "Frequency (days)")
            if freq <= 0:
                raise ValueError("Frequency must be > 0.")
            self.result = {
                "name": name,
                "value": value,
                "start_date": start_date,
                "end_date": end_date,
                "frequency_days": freq,
                "adjusts_with_inflation": bool(self.infl_var.get()),
                "is_pre_tax": bool(self.pre_tax_var.get()),
            }
            self.destroy()
        except ValueError as e:
            messagebox.showerror("Invalid input", str(e), parent=self)

class TaxBracketDialog(SimpleDialog):
    def __init__(self, parent, title, bracket=None):
        super().__init__(parent, title)
        self.bracket = bracket or {}
        ttk.Label(self.body, text="Upper taxable-income limit ($, blank = no upper limit):").grid(row=0, column=0, sticky="w", pady=4)
        ttk.Label(self.body, text="Marginal rate (decimal, e.g. 0.22):").grid(row=1, column=0, sticky="w", pady=4)

        limit = self.bracket.get("limit", "")
        self.limit_var = tk.StringVar(value="" if limit in (None, "") else str(limit))
        self.rate_var = tk.StringVar(value=str(self.bracket.get("rate", "")))
        ttk.Entry(self.body, textvariable=self.limit_var, width=24).grid(row=0, column=1, pady=4, sticky="ew")
        ttk.Entry(self.body, textvariable=self.rate_var, width=24).grid(row=1, column=1, pady=4, sticky="ew")
        self.body.columnconfigure(1, weight=1)
        self.add_ok_cancel()

    def on_ok(self):
        try:
            limit_text = self.limit_var.get().strip()
            if limit_text == "":
                limit = None
            else:
                limit = parse_float(limit_text, "Upper limit")
                if limit <= 0:
                    raise ValueError("Upper limit must be > 0 (or blank for top bracket).")
            rate = parse_float(self.rate_var.get(), "Marginal rate")
            if rate < 0:
                raise ValueError("Marginal rate must be >= 0.")
            self.result = {"limit": limit, "rate": rate}
            self.destroy()
        except ValueError as e:
            messagebox.showerror("Invalid input", str(e), parent=self)


class FinanceSimulatorGUI(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title(APP_TITLE)
        self.geometry("1320x860")
        self.minsize(1120, 720)

        # App state (plain dicts for easy JSON save/load)
        self.config = self.default_config()
        self.current_scenario = None  # last run Scenario object
        self.last_monte_carlo_result = None  # compact results for replotting
        self.current_expense_path = tk.StringVar(value="expenses.xlsx")
        self.status_var = tk.StringVar(value="Ready.")

        self._build_ui()
        self.refresh_all()

    # ---------------------- config/state ----------------------
    def default_config(self):
        return {
            "scenario": {
                "name": "Household Simulation",
                "start_date": "2026-11-14",
                "end_date": "2100-01-01",
            },
            "market": {
                "inflation_rate": 0.03,
                "hysa_rate": 0.045,
                "stock_market_rate": 0.08,
            },
            "tax_settings": default_tax_settings(),
            "people": [],
            "expenses": [],
        }

    def load_expenses_from_default_if_present(self):
        path = self.current_expense_path.get().strip()
        if path and os.path.exists(path):
            try:
                self.load_expenses_from_path(path, quiet=True)
            except Exception:
                pass

    # ---------------------- UI ----------------------
    def _build_ui(self):
        self.columnconfigure(0, weight=1)
        self.rowconfigure(0, weight=1)

        notebook = ttk.Notebook(self)
        notebook.grid(row=0, column=0, sticky="nsew", padx=8, pady=8)
        self.notebook = notebook

        self.sim_tab = ttk.Frame(notebook, padding=10)
        self.people_tab = ttk.Frame(notebook, padding=10)
        self.expenses_tab = ttk.Frame(notebook, padding=10)
        self.results_tab = ttk.Frame(notebook, padding=10)
        self.monte_carlo_tab = ttk.Frame(notebook, padding=10)

        notebook.add(self.sim_tab, text="Simulation")
        notebook.add(self.people_tab, text="People & Accounts")
        notebook.add(self.expenses_tab, text="Expenses")
        notebook.add(self.results_tab, text="Run & Results")
        notebook.add(self.monte_carlo_tab, text="Monte Carlo")

        self._build_sim_tab()
        self._build_people_tab()
        self._build_expenses_tab()
        self._build_results_tab()
        self._build_monte_carlo_tab()

        status = ttk.Label(self, textvariable=self.status_var, anchor="w", relief="sunken")
        status.grid(row=1, column=0, sticky="ew", padx=8, pady=(0, 8))

    def _build_sim_tab(self):
        frm = self.sim_tab
        frm.columnconfigure(1, weight=1)

        scenario_box = ttk.LabelFrame(frm, text="Scenario Settings", padding=10)
        scenario_box.grid(row=0, column=0, columnspan=2, sticky="ew", pady=(0, 10))
        for c in range(4):
            scenario_box.columnconfigure(c, weight=1)

        ttk.Label(scenario_box, text="Simulation name:").grid(row=0, column=0, sticky="w")
        ttk.Label(scenario_box, text="Start date (YYYY-MM-DD):").grid(row=0, column=2, sticky="w")
        ttk.Label(scenario_box, text="End date (YYYY-MM-DD):").grid(row=1, column=0, sticky="w", pady=(8, 0))

        self.sim_name_var = tk.StringVar()
        self.sim_start_var = tk.StringVar()
        self.sim_end_var = tk.StringVar()

        ttk.Entry(scenario_box, textvariable=self.sim_name_var).grid(row=0, column=1, sticky="ew", padx=(6, 16))
        ttk.Entry(scenario_box, textvariable=self.sim_start_var).grid(row=0, column=3, sticky="ew", padx=(6, 0))
        ttk.Entry(scenario_box, textvariable=self.sim_end_var).grid(row=1, column=1, sticky="ew", padx=(6, 16), pady=(8, 0))

        market_box = ttk.LabelFrame(frm, text="Market Assumptions (annual rates, decimals like 0.03 = 3%)", padding=10)
        market_box.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(0, 10))
        for c in range(6):
            market_box.columnconfigure(c, weight=1)

        ttk.Label(market_box, text="Inflation rate:").grid(row=0, column=0, sticky="w")
        ttk.Label(market_box, text="HYSA rate:").grid(row=0, column=2, sticky="w")
        ttk.Label(market_box, text="Stock market rate:").grid(row=0, column=4, sticky="w")

        self.inflation_var = tk.StringVar()
        self.hysa_var = tk.StringVar()
        self.stock_var = tk.StringVar()
        ttk.Entry(market_box, textvariable=self.inflation_var, width=10).grid(row=0, column=1, sticky="ew", padx=(6, 16))
        ttk.Entry(market_box, textvariable=self.hysa_var, width=10).grid(row=0, column=3, sticky="ew", padx=(6, 16))
        ttk.Entry(market_box, textvariable=self.stock_var, width=10).grid(row=0, column=5, sticky="ew", padx=(6, 0))

        tax_box = ttk.LabelFrame(frm, text="Tax Settings", padding=10)
        tax_box.grid(row=2, column=0, columnspan=2, sticky="nsew", pady=(0, 10))
        tax_box.columnconfigure(1, weight=1)
        tax_box.columnconfigure(3, weight=1)
        tax_box.columnconfigure(5, weight=1)

        self.tax_mode_var = tk.StringVar(value="detailed")
        self.effective_tax_rate_var = tk.StringVar()
        self.fica_rate_var = tk.StringVar()
        self.state_tax_rate_var = tk.StringVar()
        self.std_deduction_var = tk.StringVar()

        ttk.Label(tax_box, text="Tax mode:").grid(row=0, column=0, sticky="w")
        mode_box = ttk.Frame(tax_box)
        mode_box.grid(row=0, column=1, columnspan=5, sticky="w")
        ttk.Radiobutton(
            mode_box, text="Detailed (FICA + federal brackets + state)",
            variable=self.tax_mode_var, value="detailed", command=self._refresh_tax_mode_ui,
        ).pack(side="left")
        ttk.Radiobutton(
            mode_box, text="Effective tax rate only (replaces all other taxes)",
            variable=self.tax_mode_var, value="effective", command=self._refresh_tax_mode_ui,
        ).pack(side="left", padx=(12, 0))

        ttk.Label(tax_box, text="Effective tax rate (decimal, e.g. 0.25):").grid(row=1, column=0, sticky="w", pady=(8, 0))
        self.effective_tax_rate_entry = ttk.Entry(tax_box, textvariable=self.effective_tax_rate_var, width=12)
        self.effective_tax_rate_entry.grid(row=1, column=1, sticky="w", padx=(6, 16), pady=(8, 0))

        ttk.Label(tax_box, text="FICA rate:").grid(row=1, column=2, sticky="w", pady=(8, 0))
        self.fica_rate_entry = ttk.Entry(tax_box, textvariable=self.fica_rate_var, width=12)
        self.fica_rate_entry.grid(row=1, column=3, sticky="w", padx=(6, 16), pady=(8, 0))

        ttk.Label(tax_box, text="State tax rate (on gross):").grid(row=1, column=4, sticky="w", pady=(8, 0))
        self.state_tax_rate_entry = ttk.Entry(tax_box, textvariable=self.state_tax_rate_var, width=12)
        self.state_tax_rate_entry.grid(row=1, column=5, sticky="w", padx=(6, 0), pady=(8, 0))

        ttk.Label(tax_box, text="Single standard deduction ($, 2026 base):").grid(row=2, column=0, sticky="w", pady=(8, 0))
        self.std_deduction_entry = ttk.Entry(tax_box, textvariable=self.std_deduction_var, width=16)
        self.std_deduction_entry.grid(row=2, column=1, sticky="w", padx=(6, 16), pady=(8, 0))
        ttk.Label(
            tax_box,
            text="Joint filing uses 2x standard deduction and 2x bracket limits. Brackets are inflation-indexed.",
        ).grid(row=2, column=2, columnspan=4, sticky="w", pady=(8, 0))

        brackets_frame = ttk.Frame(tax_box)
        brackets_frame.grid(row=3, column=0, columnspan=6, sticky="nsew", pady=(10, 0))
        brackets_frame.columnconfigure(0, weight=1)
        brackets_frame.rowconfigure(1, weight=1)
        ttk.Label(brackets_frame, text="Federal brackets (single filer): upper limit in $; top row limit blank = no upper limit").grid(row=0, column=0, sticky="w")

        self.tax_brackets_tree = ttk.Treeview(
            brackets_frame, columns=("limit", "rate"), show="headings", height=5, selectmode="browse"
        )
        self.tax_brackets_tree.heading("limit", text="Upper taxable-income limit ($)")
        self.tax_brackets_tree.heading("rate", text="Marginal rate (decimal)")
        self.tax_brackets_tree.column("limit", width=260, anchor="center")
        self.tax_brackets_tree.column("rate", width=180, anchor="center")
        self.tax_brackets_tree.grid(row=1, column=0, sticky="nsew", pady=(4, 0))
        tax_scroll = ttk.Scrollbar(brackets_frame, orient="vertical", command=self.tax_brackets_tree.yview)
        tax_scroll.grid(row=1, column=1, sticky="ns", pady=(4, 0))
        self.tax_brackets_tree.configure(yscrollcommand=tax_scroll.set)

        tax_btns = ttk.Frame(brackets_frame)
        tax_btns.grid(row=2, column=0, columnspan=2, sticky="w", pady=(6, 0))
        ttk.Button(tax_btns, text="Add Bracket", command=self.add_tax_bracket).pack(side="left")
        ttk.Button(tax_btns, text="Edit Bracket", command=self.edit_tax_bracket).pack(side="left", padx=6)
        ttk.Button(tax_btns, text="Delete Bracket", command=self.delete_tax_bracket).pack(side="left")
        self._detailed_tax_entries = [self.fica_rate_entry, self.state_tax_rate_entry, self.std_deduction_entry]

        actions = ttk.LabelFrame(frm, text="Configuration", padding=10)
        actions.grid(row=3, column=0, columnspan=2, sticky="ew", pady=(0, 10))
        ttk.Button(actions, text="Apply Simulation/Market/Tax Settings", command=self.apply_sim_market_settings).pack(side="left")
        ttk.Button(actions, text="New Simulation (Reset)", command=self.new_simulation).pack(side="left", padx=8)
        ttk.Button(actions, text="Save Config (JSON)...", command=self.save_config_json).pack(side="left", padx=8)
        ttk.Button(actions, text="Load Config (JSON)...", command=self.load_config_json).pack(side="left", padx=8)
        ttk.Button(actions, text="Load Baseline Test...", command=self.load_baseline_test).pack(side="left", padx=8)

        summary = ttk.LabelFrame(frm, text="Current Configuration Summary", padding=10)
        summary.grid(row=4, column=0, columnspan=2, sticky="nsew")
        frm.rowconfigure(4, weight=1)
        self.summary_text = tk.Text(summary, height=18, wrap="word")
        self.summary_text.pack(fill="both", expand=True)
        self.summary_text.configure(state="disabled")

    def _build_people_tab(self):
        frm = self.people_tab
        frm.columnconfigure(0, weight=1)
        frm.columnconfigure(1, weight=1)
        frm.rowconfigure(1, weight=1)

        people_box = ttk.LabelFrame(frm, text="People", padding=8)
        people_box.grid(row=0, column=0, rowspan=2, sticky="nsew", padx=(0, 8))
        people_box.rowconfigure(0, weight=1)
        people_box.columnconfigure(0, weight=1)

        self.people_tree = ttk.Treeview(
            people_box, columns=("name", "age", "retirement", "filing_status", "spouse"),
            show="headings", selectmode="browse", height=14,
        )
        for col, text, w in [
            ("name", "Name", 140),
            ("age", "Age", 60),
            ("retirement", "Retirement Date", 110),
            ("filing_status", "Filing Status", 110),
            ("spouse", "Spouse", 110),
        ]:
            self.people_tree.heading(col, text=text)
            self.people_tree.column(col, width=w, anchor="w" if col == "name" else "center")
        self.people_tree.grid(row=0, column=0, sticky="nsew")
        ppl_scroll = ttk.Scrollbar(people_box, orient="vertical", command=self.people_tree.yview)
        ppl_scroll.grid(row=0, column=1, sticky="ns")
        self.people_tree.configure(yscrollcommand=ppl_scroll.set)
        self.people_tree.bind("<<TreeviewSelect>>", lambda e: self.refresh_person_details())

        ppl_btns = ttk.Frame(people_box)
        ppl_btns.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(8, 0))
        ttk.Button(ppl_btns, text="Add Person", command=self.add_person).pack(side="left")
        ttk.Button(ppl_btns, text="Edit Person", command=self.edit_person).pack(side="left", padx=6)
        ttk.Button(ppl_btns, text="Delete Person", command=self.delete_person).pack(side="left")

        income_box = ttk.LabelFrame(frm, text="Income Sources (selected person)", padding=8)
        income_box.grid(row=0, column=1, sticky="nsew", pady=(0, 8))
        income_box.rowconfigure(0, weight=1)
        income_box.columnconfigure(0, weight=1)
        self.income_tree = ttk.Treeview(income_box, columns=("name", "annual", "start", "end"), show="headings", selectmode="browse", height=7)
        for col, text, w in [("name", "Name", 170), ("annual", "Annual Income", 120), ("start", "Start", 110), ("end", "End", 110)]:
            self.income_tree.heading(col, text=text)
            self.income_tree.column(col, width=w, anchor="center")
        self.income_tree.grid(row=0, column=0, sticky="nsew")
        inc_scroll = ttk.Scrollbar(income_box, orient="vertical", command=self.income_tree.yview)
        inc_scroll.grid(row=0, column=1, sticky="ns")
        self.income_tree.configure(yscrollcommand=inc_scroll.set)
        inc_btns = ttk.Frame(income_box)
        inc_btns.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(8, 0))
        ttk.Button(inc_btns, text="Add Income", command=self.add_income).pack(side="left")
        ttk.Button(inc_btns, text="Edit Income", command=self.edit_income).pack(side="left", padx=6)
        ttk.Button(inc_btns, text="Delete Income", command=self.delete_income).pack(side="left")

        acct_box = ttk.LabelFrame(frm, text="Accounts (selected person)", padding=8)
        acct_box.grid(row=1, column=1, sticky="nsew")
        acct_box.rowconfigure(0, weight=1)
        acct_box.columnconfigure(0, weight=1)
        self.account_tree = ttk.Treeview(
            acct_box,
            columns=("name", "type", "balance", "liquid", "contrib", "freq", "match"),
            show="headings",
            selectmode="browse",
            height=8,
        )
        cols = [
            ("name", "Name", 160),
            ("type", "Type", 90),
            ("balance", "Balance", 100),
            ("liquid", "Liquid", 60),
            ("contrib", "Contribution", 100),
            ("freq", "Freq (days)", 80),
            ("match", "Match %", 70),
        ]
        for col, text, w in cols:
            self.account_tree.heading(col, text=text)
            self.account_tree.column(col, width=w, anchor="center")
        self.account_tree.grid(row=0, column=0, sticky="nsew")
        acct_scroll = ttk.Scrollbar(acct_box, orient="vertical", command=self.account_tree.yview)
        acct_scroll.grid(row=0, column=1, sticky="ns")
        self.account_tree.configure(yscrollcommand=acct_scroll.set)
        acct_btns = ttk.Frame(acct_box)
        acct_btns.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(8, 0))
        ttk.Button(acct_btns, text="Add Account", command=self.add_account).pack(side="left")
        ttk.Button(acct_btns, text="Edit Account", command=self.edit_account).pack(side="left", padx=6)
        ttk.Button(acct_btns, text="Delete Account", command=self.delete_account).pack(side="left")

    def _build_expenses_tab(self):
        frm = self.expenses_tab
        frm.columnconfigure(0, weight=1)
        frm.rowconfigure(1, weight=1)

        top = ttk.Frame(frm)
        top.grid(row=0, column=0, sticky="ew", pady=(0, 8))
        top.columnconfigure(1, weight=1)
        ttk.Label(top, text="Expenses file:").grid(row=0, column=0, sticky="w")
        ttk.Entry(top, textvariable=self.current_expense_path).grid(row=0, column=1, sticky="ew", padx=6)
        ttk.Button(top, text="Browse...", command=self.browse_expense_file).grid(row=0, column=2)
        ttk.Button(top, text="Load Excel", command=self.load_expenses).grid(row=0, column=3, padx=6)
        ttk.Button(top, text="Save Excel", command=self.save_expenses).grid(row=0, column=4)

        box = ttk.LabelFrame(frm, text="Expenses", padding=8)
        box.grid(row=1, column=0, sticky="nsew")
        box.rowconfigure(0, weight=1)
        box.columnconfigure(0, weight=1)

        self.expense_tree = ttk.Treeview(
            box,
            columns=("name", "value", "start", "end", "freq", "infl"),
            show="headings",
            selectmode="browse",
        )
        cols = [
            ("name", "Name", 240),
            ("value", "Value", 100),
            ("start", "Start Date", 110),
            ("end", "End Date", 110),
            ("freq", "Frequency (days)", 110),
            ("infl", "Adjusts w/ Inflation", 130),
        ]
        for col, text, w in cols:
            self.expense_tree.heading(col, text=text)
            self.expense_tree.column(col, width=w, anchor="center")
        self.expense_tree.grid(row=0, column=0, sticky="nsew")
        scroll = ttk.Scrollbar(box, orient="vertical", command=self.expense_tree.yview)
        scroll.grid(row=0, column=1, sticky="ns")
        self.expense_tree.configure(yscrollcommand=scroll.set)

        btns = ttk.Frame(box)
        btns.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(8, 0))
        ttk.Button(btns, text="Add Expense", command=self.add_expense).pack(side="left")
        ttk.Button(btns, text="Edit Expense", command=self.edit_expense).pack(side="left", padx=6)
        ttk.Button(btns, text="Delete Expense", command=self.delete_expense).pack(side="left")
        ttk.Button(btns, text="Load Sample Expenses", command=self.load_sample_expenses).pack(side="left", padx=18)

    def _build_monte_carlo_tab(self):
        frm = self.monte_carlo_tab
        frm.columnconfigure(0, weight=1)
        frm.rowconfigure(2, weight=1)

        controls = ttk.LabelFrame(frm, text="Monte Carlo Settings", padding=10)
        controls.grid(row=0, column=0, sticky="ew")
        for c in range(8):
            controls.columnconfigure(c, weight=1)

        self.mc_infl_min_var = tk.StringVar(value="0.01")
        self.mc_infl_max_var = tk.StringVar(value="0.06")
        self.mc_hysa_min_var = tk.StringVar(value="0.02")
        self.mc_hysa_max_var = tk.StringVar(value="0.06")
        self.mc_stock_min_var = tk.StringVar(value="-0.15")
        self.mc_stock_max_var = tk.StringVar(value="0.18")
        self.mc_runs_var = tk.StringVar(value="5")
        self.mc_emergency_amount_var = tk.StringVar(value="2500")
        self.mc_emergency_prob_var = tk.StringVar(value="0.10")

        ttk.Label(controls, text="Inflation min/max (annual):").grid(row=0, column=0, sticky="w")
        ttk.Entry(controls, textvariable=self.mc_infl_min_var, width=8).grid(row=0, column=1, sticky="w", padx=4)
        ttk.Entry(controls, textvariable=self.mc_infl_max_var, width=8).grid(row=0, column=2, sticky="w", padx=4)

        ttk.Label(controls, text="HYSA min/max (annual):").grid(row=0, column=3, sticky="w")
        ttk.Entry(controls, textvariable=self.mc_hysa_min_var, width=8).grid(row=0, column=4, sticky="w", padx=4)
        ttk.Entry(controls, textvariable=self.mc_hysa_max_var, width=8).grid(row=0, column=5, sticky="w", padx=4)

        ttk.Label(controls, text="Stock min/max (annual):").grid(row=0, column=6, sticky="w")
        ttk.Entry(controls, textvariable=self.mc_stock_min_var, width=8).grid(row=0, column=7, sticky="w", padx=4)
        ttk.Entry(controls, textvariable=self.mc_stock_max_var, width=8).grid(row=0, column=8 if False else 7, sticky="e", padx=4)  # placeholder

        # Re-layout row 0 cleanly with extra entries
        for child in controls.grid_slaves(row=0):
            child.grid_forget()
        ttk.Label(controls, text="Inflation min/max (annual):").grid(row=0, column=0, sticky="w")
        ttk.Entry(controls, textvariable=self.mc_infl_min_var, width=8).grid(row=0, column=1, sticky="w", padx=(4, 2))
        ttk.Entry(controls, textvariable=self.mc_infl_max_var, width=8).grid(row=0, column=2, sticky="w", padx=(2, 12))
        ttk.Label(controls, text="HYSA min/max (annual):").grid(row=0, column=3, sticky="w")
        ttk.Entry(controls, textvariable=self.mc_hysa_min_var, width=8).grid(row=0, column=4, sticky="w", padx=(4, 2))
        ttk.Entry(controls, textvariable=self.mc_hysa_max_var, width=8).grid(row=0, column=5, sticky="w", padx=(2, 12))
        ttk.Label(controls, text="Stock min/max (annual):").grid(row=0, column=6, sticky="w")
        ttk.Entry(controls, textvariable=self.mc_stock_min_var, width=8).grid(row=0, column=7, sticky="w", padx=(4, 2))
        ttk.Entry(controls, textvariable=self.mc_stock_max_var, width=8).grid(row=0, column=8, sticky="w", padx=(2, 0))

        ttk.Label(controls, text="Emergency expense amount ($, today's $):").grid(row=1, column=0, sticky="w", pady=(8, 0))
        ttk.Entry(controls, textvariable=self.mc_emergency_amount_var, width=10).grid(row=1, column=1, sticky="w", padx=4, pady=(8, 0))
        ttk.Label(controls, text="Annual probability (0-1):").grid(row=1, column=2, sticky="w", pady=(8, 0))
        ttk.Entry(controls, textvariable=self.mc_emergency_prob_var, width=8).grid(row=1, column=3, sticky="w", padx=4, pady=(8, 0))
        ttk.Label(controls, text="Number of runs:").grid(row=1, column=4, sticky="w", pady=(8, 0))
        ttk.Entry(controls, textvariable=self.mc_runs_var, width=8).grid(row=1, column=5, sticky="w", padx=4, pady=(8, 0))
        ttk.Button(controls, text="Run Monte Carlo", command=self.run_monte_carlo).grid(row=1, column=6, sticky="w", padx=(8, 4), pady=(8, 0))
        self.mc_progress_var = tk.DoubleVar(value=0.0)
        self.mc_progress = ttk.Progressbar(controls, variable=self.mc_progress_var, maximum=100, mode="determinate")
        self.mc_progress.grid(row=1, column=7, columnspan=2, sticky="ew", padx=(8, 0), pady=(8, 0))
        self.mc_progress_label_var = tk.StringVar(value="0 / 0 runs")
        ttk.Label(controls, textvariable=self.mc_progress_label_var).grid(row=2, column=7, columnspan=2, sticky="e", pady=(4, 0))

        ttk.Label(controls, text="Display:").grid(row=3, column=0, sticky="w", pady=(8, 0))
        self.mc_display_mode_var = tk.StringVar(value="Percentile bands (all runs)")
        self.mc_display_mode_combo = ttk.Combobox(
            controls,
            textvariable=self.mc_display_mode_var,
            values=["Percentile bands (all runs)", "All runs", "Single run"],
            state="readonly",
            width=24,
        )
        self.mc_display_mode_combo.grid(row=3, column=1, columnspan=2, sticky="w", padx=4, pady=(8, 0))

        ttk.Label(controls, text="Single run #:").grid(row=3, column=3, sticky="w", pady=(8, 0))
        self.mc_single_run_var = tk.StringVar(value="1")
        self.mc_single_run_entry = ttk.Entry(controls, textvariable=self.mc_single_run_var, width=8)
        self.mc_single_run_entry.grid(row=3, column=4, sticky="w", padx=4, pady=(8, 0))

        self.mc_show_representative_var = tk.BooleanVar(value=True)
        ttk.Checkbutton(
            controls,
            text="Show representative 25th/median/75th end-net-worth runs",
            variable=self.mc_show_representative_var,
        ).grid(row=3, column=5, columnspan=3, sticky="w", padx=(8, 0), pady=(8, 0))

        ttk.Button(controls, text="Replot", command=self.replot_monte_carlo).grid(
            row=3, column=8, sticky="e", padx=(4, 0), pady=(8, 0)
        )

        ttk.Label(controls, text="Rates change monthly with a realistic random walk (bounded by min/max).").grid(
            row=2, column=0, columnspan=7, sticky="w", pady=(4, 0)
        )

        out_box = ttk.LabelFrame(frm, text="Monte Carlo Output", padding=8)
        out_box.grid(row=2, column=0, sticky="nsew", pady=(10, 0))
        out_box.rowconfigure(0, weight=1)
        out_box.columnconfigure(0, weight=1)
        self.mc_output = tk.Text(out_box, wrap="word")
        self.mc_output.grid(row=0, column=0, sticky="nsew")
        mc_scroll = ttk.Scrollbar(out_box, orient="vertical", command=self.mc_output.yview)
        mc_scroll.grid(row=0, column=1, sticky="ns")
        self.mc_output.configure(yscrollcommand=mc_scroll.set)

    def _percentile(self, values, q):
        if not values:
            return 0.0
        xs = sorted(float(v) for v in values)
        if len(xs) == 1:
            return xs[0]
        pos = (len(xs) - 1) * (q / 100.0)
        lo = int(math.floor(pos))
        hi = int(math.ceil(pos))
        if lo == hi:
            return xs[lo]
        frac = pos - lo
        return xs[lo] * (1 - frac) + xs[hi] * frac

    def _mc_run_metric(self, dates, total_series, threshold=10000.0):
        """
        Rank runs for representative selection.
        If end net worth < threshold: use date when threshold was first breached below threshold
        (later is better). If never below threshold / ends >= threshold, treat as better.
        Returns tuple where larger means better.
        """
        if not total_series or not dates:
            return (0, 0.0, 0.0)
        end_val = float(total_series[-1])
        end_ord = dates[-1].toordinal() if hasattr(dates[-1], "toordinal") else len(dates) - 1
        below_idx = None
        for i, v in enumerate(total_series):
            if float(v) < threshold:
                below_idx = i
                break
        if end_val < threshold and below_idx is not None:
            d = dates[below_idx]
            d_ord = d.toordinal() if hasattr(d, "toordinal") else below_idx
            # Worse group (hit/below threshold): later hit date is better.
            return (0, float(d_ord), end_val)
        # Better group (did not end below threshold): prefer higher end net worth.
        return (1, float(end_ord), end_val)

    def _pick_representative_run_index(self, run_metrics, percentile):
        """Pick run index whose rank is closest to requested percentile (0-100)."""
        if not run_metrics:
            return None
        ranked = sorted(list(enumerate(run_metrics)), key=lambda x: x[1])  # (run_idx, metric)
        n = len(ranked)
        if n == 1:
            return ranked[0][0]
        pos = int(round((percentile / 100.0) * (n - 1)))
        pos = max(0, min(n - 1, pos))
        return ranked[pos][0]

    def _render_monte_carlo_plot(self, result, display_mode=None, single_run_1based=None, show_representative=None):
        dates = result["dates"]
        liquid_runs = result["liquid_runs"]
        total_runs = result["total_runs"]
        market_paths = result["market_paths"]
        market_dates = result.get("market_dates") or dates
        runs = len(total_runs)

        if not dates or runs == 0:
            raise ValueError("No Monte Carlo results to plot.")

        def series_percentiles(runs_data, q):
            return [self._percentile([run[idx] for run in runs_data], q) for idx in range(len(dates))]

        liq_p25 = series_percentiles(liquid_runs, 25)
        liq_p50 = series_percentiles(liquid_runs, 50)
        liq_p75 = series_percentiles(liquid_runs, 75)
        tot_p25 = series_percentiles(total_runs, 25)
        tot_p50 = series_percentiles(total_runs, 50)
        tot_p75 = series_percentiles(total_runs, 75)

        run_metrics = [self._mc_run_metric(dates, total_runs[i], threshold=10000.0) for i in range(runs)]
        rep_indices = {
            "25th": self._pick_representative_run_index(run_metrics, 25),
            "Median": self._pick_representative_run_index(run_metrics, 50),
            "75th": self._pick_representative_run_index(run_metrics, 75),
        }

        if display_mode is None:
            display_mode = (self.mc_display_mode_var.get() or "Percentile bands (all runs)").strip()
        if show_representative is None:
            show_representative = bool(self.mc_show_representative_var.get())

        selected_single = None
        if display_mode == "Single run":
            if single_run_1based is None:
                single_run_1based = parse_int(self.mc_single_run_var.get(), "Single run #")
            if single_run_1based < 1 or single_run_1based > runs:
                raise ValueError(f"Single run # must be between 1 and {runs}.")
            selected_single = single_run_1based - 1

        fig, (ax, ax2) = plt.subplots(
            2, 1, figsize=(13, 9), sharex=True,
            gridspec_kw={"height_ratios": [2.2, 1.2]},
        )

        if display_mode == "Percentile bands (all runs)":
            ax.plot(dates, tot_p50, label="Total Net Worth (Median)", color="forestgreen", linewidth=2.2)
            ax.plot(dates, tot_p75, label="Total Net Worth (75th)", color="forestgreen", linewidth=1.4, linestyle="--", alpha=0.9)
            ax.plot(dates, tot_p25, label="Total Net Worth (25th)", color="forestgreen", linewidth=1.4, linestyle="--", alpha=0.9)
            ax.fill_between(dates, tot_p25, tot_p75, color="forestgreen", alpha=0.10)
            ax.plot(dates, liq_p50, label="Liquid Net Worth (Median)", color="dodgerblue", linewidth=2.2)
            ax.plot(dates, liq_p75, label="Liquid Net Worth (75th)", color="dodgerblue", linewidth=1.4, linestyle="--", alpha=0.9)
            ax.plot(dates, liq_p25, label="Liquid Net Worth (25th)", color="dodgerblue", linewidth=1.4, linestyle="--", alpha=0.9)
            ax.fill_between(dates, liq_p25, liq_p75, color="dodgerblue", alpha=0.10)
            title_detail = "median with 25th-75th percentile band"
        elif display_mode == "All runs":
            all_alpha = min(0.35, max(0.02, 2.0 / max(1, runs)))
            for i in range(runs):
                ax.plot(dates, total_runs[i], color="forestgreen", alpha=all_alpha, linewidth=1.0)
                ax.plot(dates, liquid_runs[i], color="dodgerblue", alpha=all_alpha, linewidth=0.9)
            from matplotlib.lines import Line2D
            ax.plot([], [], color="forestgreen", linewidth=2, label="Total Net Worth (all runs)")
            ax.plot([], [], color="dodgerblue", linewidth=2, label="Liquid Net Worth (all runs)")
            title_detail = "all runs"
        else:
            i = selected_single if selected_single is not None else 0
            ax.plot(dates, total_runs[i], label=f"Total Net Worth (Run {i + 1})", color="forestgreen", linewidth=2.2)
            ax.plot(dates, liquid_runs[i], label=f"Liquid Net Worth (Run {i + 1})", color="dodgerblue", linewidth=2.0)
            title_detail = f"single run #{i + 1}"

        if show_representative:
            rep_styles = {
                "25th": {"color": "#8c564b", "ls": "--", "lw": 1.8},
                "Median": {"color": "#111111", "ls": "-", "lw": 2.0},
                "75th": {"color": "#9467bd", "ls": "--", "lw": 1.8},
            }
            seen = set()
            for label in ["25th", "Median", "75th"]:
                idx = rep_indices.get(label)
                if idx is None or idx in seen:
                    continue
                seen.add(idx)
                st = rep_styles[label]
                ax.plot(
                    dates, total_runs[idx], color=st["color"], linestyle=st["ls"], linewidth=st["lw"],
                    label=f"Representative {label} End-Net-Worth Run (#{idx + 1}, Total)",
                )

        ax.set_title(
            f"Monte Carlo Net Worth (Real 2026 Dollars)\n{runs} runs | {title_detail}",
            fontsize=14, fontweight="bold",
        )
        ax.set_ylabel("Amount ($)", fontsize=12)
        ax.grid(True, linestyle=":", alpha=0.6)
        ax.legend(loc="upper left", fontsize=8)

        from matplotlib.lines import Line2D
        if display_mode == "Single run" and selected_single is not None:
            path = market_paths[selected_single]
            ax2.plot(market_dates, [v * 100 for v in path["inflation"]], color="tab:red", linewidth=2.0, label=f"Inflation (Run {selected_single + 1})")
            ax2.plot(market_dates, [v * 100 for v in path["hysa"]], color="tab:blue", linewidth=2.0, label=f"HYSA (Run {selected_single + 1})")
            ax2.plot(market_dates, [v * 100 for v in path["stock"]], color="tab:green", linewidth=2.0, label=f"Stock (Run {selected_single + 1})")
            ax2.legend(loc="upper left", fontsize=9)
            ax2.set_title(f"Market Conditions Over Time (Monthly, Run {selected_single + 1})", fontsize=11)
        else:
            path_alpha = min(0.35, max(0.01, 2.5 / max(1, runs)))
            for path in market_paths:
                ax2.plot(market_dates, [v * 100 for v in path["inflation"]], color="tab:red", alpha=path_alpha, linewidth=1.0)
                ax2.plot(market_dates, [v * 100 for v in path["hysa"]], color="tab:blue", alpha=path_alpha, linewidth=1.0)
                ax2.plot(market_dates, [v * 100 for v in path["stock"]], color="tab:green", alpha=path_alpha, linewidth=1.0)
            ax2.legend(
                handles=[
                    Line2D([0], [0], color="tab:red", lw=2, label="Inflation (all runs)"),
                    Line2D([0], [0], color="tab:blue", lw=2, label="HYSA (all runs)"),
                    Line2D([0], [0], color="tab:green", lw=2, label="Stock (all runs)"),
                ],
                loc="upper left", fontsize=9,
            )
            ax2.set_title("Market Conditions Over Time (Monthly, All Runs)", fontsize=11)
        ax2.set_xlabel("Date", fontsize=12)
        ax2.set_ylabel("Annual Rate (%)", fontsize=11)
        ax2.grid(True, linestyle=":", alpha=0.6)
        fig.tight_layout()
        return fig, rep_indices

    def replot_monte_carlo(self):
        result = getattr(self, "last_monte_carlo_result", None)
        if not result:
            return
        try:
            plt.close("all")
            fig, _ = self._render_monte_carlo_plot(result)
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
            self.set_status("Monte Carlo plot updated.")
        except Exception as e:
            # Don't pop modal dialogs during focus/change events; show status/message instead.
            self.set_status("Monte Carlo replot failed.")
            self.append_mc_output(f"Replot error: {e}")

    def run_monte_carlo(self):
        try:
            runs = parse_int(self.mc_runs_var.get(), "Number of runs")
            if runs <= 0:
                raise ValueError("Number of runs must be > 0.")
            if runs > 2000:
                raise ValueError("Number of runs is too large (max 2000).")

            infl_min = parse_float(self.mc_infl_min_var.get(), "Inflation min")
            infl_max = parse_float(self.mc_infl_max_var.get(), "Inflation max")
            hysa_min = parse_float(self.mc_hysa_min_var.get(), "HYSA min")
            hysa_max = parse_float(self.mc_hysa_max_var.get(), "HYSA max")
            stock_min = parse_float(self.mc_stock_min_var.get(), "Stock min")
            stock_max = parse_float(self.mc_stock_max_var.get(), "Stock max")
            for name, lo, hi in [
                ("Inflation", infl_min, infl_max),
                ("HYSA", hysa_min, hysa_max),
                ("Stock", stock_min, stock_max),
            ]:
                if hi < lo:
                    raise ValueError(f"{name} max must be >= min.")

            emergency_amount = parse_float(self.mc_emergency_amount_var.get(), "Emergency expense amount")
            emergency_prob = parse_float(self.mc_emergency_prob_var.get(), "Emergency annual probability")
            if emergency_amount < 0:
                raise ValueError("Emergency expense amount must be >= 0.")
            if emergency_prob < 0 or emergency_prob > 1:
                raise ValueError("Emergency annual probability must be between 0 and 1.")

            mv = {
                "enabled": True,
                "inflation_min": infl_min, "inflation_max": infl_max,
                "hysa_min": hysa_min, "hysa_max": hysa_max,
                "stock_min": stock_min, "stock_max": stock_max,
            }
            ee = {"amount": emergency_amount, "annual_probability": emergency_prob}

            self.clear_mc_output()
            self.append_mc_output("Running Monte Carlo simulations...")
            self.append_mc_output(f"Runs: {runs}")
            self.append_mc_output(f"Inflation range: {infl_min} to {infl_max} (monthly random walk)")
            self.append_mc_output(f"HYSA range:      {hysa_min} to {hysa_max} (monthly random walk)")
            self.append_mc_output(f"Stock range:     {stock_min} to {stock_max} (monthly random walk)")
            self.append_mc_output(f"Emergency expense: {fmt_money(emergency_amount)} with annual probability {emergency_prob:.2%}")
            self.set_status("Running Monte Carlo...")
            self.mc_progress_var.set(0.0)
            self.mc_progress_label_var.set(f"0 / {runs} runs")
            self.update_idletasks()

            liquid_runs = []
            total_runs = []
            dates = None
            final_liquids = []
            final_totals = []
            market_dates = None
            market_paths = []  # list of dicts with inflation/hysa/stock histories (shared dates)

            for i in range(runs):
                scenario = self.build_simulation_objects(
                    market_variation=mv,
                    emergency_expense=ee,
                    rng=random.Random(1000 + i),
                    verbose=False,
                    history_sample="monthly",      # store month-to-month instead of day-to-day
                    record_ledgers=False,          # skip detailed ledgers for Monte Carlo
                    record_account_series=False,   # skip per-account history for Monte Carlo
                )
                # Suppress per-run simulation printouts.
                with contextlib.redirect_stdout(io.StringIO()):
                    scenario.run_simulation()
                if dates is None:
                    dates = list(scenario.history_dates)
                    market_dates = list(scenario.market_history_dates)
                if len(scenario.history_liquid_nw) != len(dates) or len(scenario.history_total_nw) != len(dates):
                    raise ValueError("Monte Carlo run produced inconsistent timeline length.")
                # Store compact monthly series only (reduces memory vs daily).
                liquid_runs.append(list(scenario.history_liquid_nw))
                total_runs.append(list(scenario.history_total_nw))
                final_liquids.append(scenario.history_liquid_nw[-1] if scenario.history_liquid_nw else 0.0)
                final_totals.append(scenario.history_total_nw[-1] if scenario.history_total_nw else 0.0)
                market_paths.append({
                    "inflation": list(scenario.market_history_inflation),
                    "hysa": list(scenario.market_history_hysa),
                    "stock": list(scenario.market_history_stock),
                })
                del scenario

                done = i + 1
                self.mc_progress_var.set((done / runs) * 100.0)
                self.mc_progress_label_var.set(f"{done} / {runs} runs")
                if done == 1 or done % max(1, runs // 20) == 0 or done == runs:
                    self.set_status(f"Monte Carlo: {done}/{runs} runs complete...")
                self.update_idletasks()

            if not dates:
                raise ValueError("No simulation history was produced.")

            # Store compact result for replotting when display settings change.
            self.last_monte_carlo_result = {
                "dates": list(dates),
                "liquid_runs": liquid_runs,
                "total_runs": total_runs,
                "market_dates": list(market_dates or dates),
                "market_paths": market_paths,
                "runs": runs,
            }

            # Summary output (percentiles + representative runs).
            run_metrics = [self._mc_run_metric(dates, total_runs[i], threshold=10000.0) for i in range(runs)]
            rep_indices = {
                "25th": self._pick_representative_run_index(run_metrics, 25),
                "Median": self._pick_representative_run_index(run_metrics, 50),
                "75th": self._pick_representative_run_index(run_metrics, 75),
            }

            self.append_mc_output("")
            self.append_mc_output("Final net worth percentiles (real 2026 dollars):")
            self.append_mc_output(f"  Liquid P25: {fmt_money(self._percentile(final_liquids, 25))}")
            self.append_mc_output(f"  Liquid P50: {fmt_money(self._percentile(final_liquids, 50))}")
            self.append_mc_output(f"  Liquid P75: {fmt_money(self._percentile(final_liquids, 75))}")
            self.append_mc_output(f"  Total  P25: {fmt_money(self._percentile(final_totals, 25))}")
            self.append_mc_output(f"  Total  P50: {fmt_money(self._percentile(final_totals, 50))}")
            self.append_mc_output(f"  Total  P75: {fmt_money(self._percentile(final_totals, 75))}")
            self.append_mc_output("")
            self.append_mc_output("Representative end-net-worth runs (total net worth; < $10,000 uses later breach date):")
            for label in ["25th", "Median", "75th"]:
                idx = rep_indices.get(label)
                if idx is None:
                    continue
                end_v = total_runs[idx][-1] if total_runs[idx] else 0.0
                below_date = None
                for d, v in zip(dates, total_runs[idx]):
                    if v < 10000:
                        below_date = d
                        break
                extra = f", first < $10,000: {below_date.date()}" if below_date is not None else ""
                self.append_mc_output(f"  {label}: Run {idx + 1} (end total {fmt_money(end_v)}{extra})")
            self.append_mc_output("")
            self.append_mc_output("Plotting Monte Carlo results...")

            fig, _ = self._render_monte_carlo_plot(self.last_monte_carlo_result)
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

            self.set_status(f"Monte Carlo complete ({runs} runs).")
        except Exception as e:
            self.set_status("Monte Carlo failed.")
            traceback.print_exc()
            messagebox.showerror("Monte Carlo error", str(e), parent=self)

    def _build_results_tab(self):
        frm = self.results_tab
        frm.columnconfigure(0, weight=1)
        frm.rowconfigure(2, weight=1)

        controls = ttk.LabelFrame(frm, text="Run Simulation", padding=10)
        controls.grid(row=0, column=0, sticky="ew", pady=(0, 10))
        for i in range(10):
            controls.columnconfigure(i, weight=0)
        controls.columnconfigure(10, weight=1)

        ttk.Button(controls, text="Run Simulation", command=self.run_simulation).grid(row=0, column=0, padx=(0, 8))
        ttk.Button(controls, text="Plot Net Worth", command=self.plot_net_worth).grid(row=0, column=1, padx=4)
        ttk.Button(controls, text="Plot Income vs Expenses", command=self.plot_income_vs_expenses).grid(row=0, column=2, padx=4)
        ttk.Button(controls, text="Plot Account Balances...", command=self.open_account_plot_dialog).grid(row=0, column=3, padx=4)

        ttk.Label(controls, text="Chart range start:").grid(row=0, column=4, padx=(16, 4))
        self.chart_start_var = tk.StringVar(value="2027-01-01")
        ttk.Entry(controls, textvariable=self.chart_start_var, width=12).grid(row=0, column=5)

        ttk.Label(controls, text="end:").grid(row=0, column=6, padx=(8, 4))
        self.chart_end_var = tk.StringVar(value="2027-12-31")
        ttk.Entry(controls, textvariable=self.chart_end_var, width=12).grid(row=0, column=7)

        ttk.Button(controls, text="Use Full Sim Range", command=self.use_full_chart_range).grid(row=0, column=8, padx=(10, 0))

        ttk.Label(controls, text="Expenses plot frequency:").grid(row=1, column=0, sticky="w", pady=(10, 0))
        self.expense_plot_freq_var = tk.StringVar(value="daily")
        ttk.Combobox(
            controls,
            textvariable=self.expense_plot_freq_var,
            values=["daily", "weekly", "monthly", "yearly"],
            state="readonly",
            width=10,
        ).grid(row=1, column=1, sticky="w", pady=(10, 0), padx=(4, 4))
        ttk.Button(controls, text="Plot Income & Expenses vs Time", command=self.plot_expenses_over_time).grid(
            row=1, column=2, sticky="w", pady=(10, 0), padx=4
        )

        # Results summary cards
        cards = ttk.Frame(frm)
        cards.grid(row=1, column=0, sticky="ew", pady=(0, 10))
        for i in range(4):
            cards.columnconfigure(i, weight=1)

        self.result_vars = {
            "people": tk.StringVar(value="0"),
            "expenses": tk.StringVar(value="0"),
            "final_liquid": tk.StringVar(value="$0.00"),
            "final_total": tk.StringVar(value="$0.00"),
        }
        self._make_stat_card(cards, 0, "People", self.result_vars["people"])
        self._make_stat_card(cards, 1, "Expenses", self.result_vars["expenses"])
        self._make_stat_card(cards, 2, "Final Liquid Net Worth (real 2026$)", self.result_vars["final_liquid"])
        self._make_stat_card(cards, 3, "Final Total Net Worth (real 2026$)", self.result_vars["final_total"])

        out_box = ttk.LabelFrame(frm, text="Simulation Output / Summary", padding=8)
        out_box.grid(row=2, column=0, sticky="nsew")
        out_box.rowconfigure(0, weight=1)
        out_box.columnconfigure(0, weight=1)
        self.output_text = tk.Text(out_box, wrap="word")
        self.output_text.grid(row=0, column=0, sticky="nsew")
        out_scroll = ttk.Scrollbar(out_box, orient="vertical", command=self.output_text.yview)
        out_scroll.grid(row=0, column=1, sticky="ns")
        self.output_text.configure(yscrollcommand=out_scroll.set)

    def _make_stat_card(self, parent, col, label, var):
        frame = ttk.LabelFrame(parent, text=label, padding=8)
        frame.grid(row=0, column=col, sticky="ew", padx=4)
        ttk.Label(frame, textvariable=var, font=("Segoe UI", 11, "bold")).pack(anchor="w")

    # ---------------------- helpers ----------------------
    def set_status(self, msg):
        self.status_var.set(msg)
        self.update_idletasks()

    def append_output(self, text):
        self.output_text.insert("end", text + "\n")
        self.output_text.see("end")

    def clear_output(self):
        self.output_text.delete("1.0", "end")

    def clear_mc_output(self):
        if hasattr(self, "mc_output"):
            self.mc_output.delete("1.0", "end")

    def append_mc_output(self, text=""):
        if hasattr(self, "mc_output"):
            self.mc_output.insert("end", text + "\n")
            self.mc_output.see("end")

    def selected_person_index(self):
        sel = self.people_tree.selection()
        if not sel:
            return None
        return int(sel[0])

    def selected_income_index(self):
        sel = self.income_tree.selection()
        if not sel:
            return None
        return int(sel[0])

    def selected_account_index(self):
        sel = self.account_tree.selection()
        if not sel:
            return None
        return int(sel[0])

    def selected_expense_index(self):
        sel = self.expense_tree.selection()
        if not sel:
            return None
        return int(sel[0])

    def get_selected_person(self):
        idx = self.selected_person_index()
        if idx is None:
            return None
        if idx < 0 or idx >= len(self.config["people"]):
            return None
        return self.config["people"][idx]

    def refresh_all(self):
        # populate vars from config
        s = self.config["scenario"]
        m = self.config["market"]
        t = normalize_tax_settings(self.config.get("tax_settings"))
        self.config["tax_settings"] = t
        self.sim_name_var.set(s.get("name", ""))
        self.sim_start_var.set(s.get("start_date", ""))
        self.sim_end_var.set(s.get("end_date", ""))
        self.inflation_var.set(str(m.get("inflation_rate", "")))
        self.hysa_var.set(str(m.get("hysa_rate", "")))
        self.stock_var.set(str(m.get("stock_market_rate", "")))
        self.refresh_tax_settings_ui()
        self.refresh_people_tree()
        self.refresh_expenses_tree()
        self.refresh_summary()
        self.refresh_result_cards()

    def refresh_people_tree(self):
        selected = self.selected_person_index()
        for item in self.people_tree.get_children():
            self.people_tree.delete(item)
        for i, p in enumerate(self.config["people"]):
            status = normalize_filing_status(p.get("filing_status"))
            status_text = PersonDialog.STATUS_LABELS[status]
            self.people_tree.insert(
                "", "end", iid=str(i),
                values=(
                    p.get("name", ""),
                    p.get("age", ""),
                    p.get("retirement_date") or "",
                    status_text,
                    p.get("spouse_name") or "",
                ),
            )
        # restore selection if possible
        if selected is not None and selected < len(self.config["people"]):
            self.people_tree.selection_set(str(selected))
            self.people_tree.focus(str(selected))
        elif self.config["people"]:
            self.people_tree.selection_set("0")
            self.people_tree.focus("0")
        self.refresh_person_details()

    def refresh_tax_settings_ui(self):
        t = normalize_tax_settings(self.config.get("tax_settings"))
        self.config["tax_settings"] = t
        self.tax_mode_var.set(t.get("mode", "detailed"))
        self.effective_tax_rate_var.set(str(t.get("effective_tax_rate", "")))
        self.fica_rate_var.set(str(t.get("fica_rate", "")))
        self.state_tax_rate_var.set(str(t.get("state_tax_rate", "")))
        self.std_deduction_var.set(str(t.get("standard_deduction_single", "")))

        for item in self.tax_brackets_tree.get_children():
            self.tax_brackets_tree.delete(item)
        for i, b in enumerate(t.get("federal_brackets_single", [])):
            limit = b.get("limit")
            limit_text = "" if limit is None else f"{float(limit):,.2f}"
            rate = b.get("rate", 0.0)
            self.tax_brackets_tree.insert("", "end", iid=str(i), values=(limit_text, f"{float(rate):.4f}".rstrip("0").rstrip(".")))
        self._refresh_tax_mode_ui()

    def _refresh_tax_mode_ui(self):
        mode = self.tax_mode_var.get().strip().lower()
        effective = mode == "effective"
        self.effective_tax_rate_entry.configure(state="normal" if effective else "disabled")
        detailed_state = "disabled" if effective else "normal"
        for entry in self._detailed_tax_entries:
            entry.configure(state=detailed_state)
        # Treeview doesn't support "disabled" the same way; ignore selection actions via handlers.

    def selected_tax_bracket_index(self):
        sel = self.tax_brackets_tree.selection()
        if not sel:
            return None
        return int(sel[0])

    def add_tax_bracket(self):
        if self.tax_mode_var.get().strip().lower() == "effective":
            messagebox.showinfo("Effective tax mode", "Switch to Detailed mode to edit federal brackets.", parent=self)
            return
        dlg = TaxBracketDialog(self, "Add Federal Bracket")
        result = dlg.show()
        if not result:
            return
        brackets = list(self.config.get("tax_settings", {}).get("federal_brackets_single", []))
        brackets.append(result)
        self.config["tax_settings"] = normalize_tax_settings({**self.config.get("tax_settings", {}), "federal_brackets_single": brackets})
        self.refresh_tax_settings_ui()
        self.refresh_summary()
        self.set_status("Added federal tax bracket.")

    def edit_tax_bracket(self):
        if self.tax_mode_var.get().strip().lower() == "effective":
            messagebox.showinfo("Effective tax mode", "Switch to Detailed mode to edit federal brackets.", parent=self)
            return
        idx = self.selected_tax_bracket_index()
        if idx is None:
            messagebox.showinfo("Select bracket", "Select a bracket to edit.", parent=self)
            return
        brackets = list(self.config.get("tax_settings", {}).get("federal_brackets_single", []))
        if idx < 0 or idx >= len(brackets):
            return
        dlg = TaxBracketDialog(self, "Edit Federal Bracket", bracket=brackets[idx])
        result = dlg.show()
        if not result:
            return
        brackets[idx] = result
        self.config["tax_settings"] = normalize_tax_settings({**self.config.get("tax_settings", {}), "federal_brackets_single": brackets})
        self.refresh_tax_settings_ui()
        self.refresh_summary()
        self.set_status("Updated federal tax bracket.")

    def delete_tax_bracket(self):
        if self.tax_mode_var.get().strip().lower() == "effective":
            messagebox.showinfo("Effective tax mode", "Switch to Detailed mode to edit federal brackets.", parent=self)
            return
        idx = self.selected_tax_bracket_index()
        if idx is None:
            messagebox.showinfo("Select bracket", "Select a bracket to delete.", parent=self)
            return
        brackets = list(self.config.get("tax_settings", {}).get("federal_brackets_single", []))
        if len(brackets) <= 1:
            messagebox.showinfo("Cannot delete", "At least one federal bracket is required.", parent=self)
            return
        del brackets[idx]
        self.config["tax_settings"] = normalize_tax_settings({**self.config.get("tax_settings", {}), "federal_brackets_single": brackets})
        self.refresh_tax_settings_ui()
        self.refresh_summary()
        self.set_status("Deleted federal tax bracket.")

    def _collect_tax_settings_from_ui(self):
        mode = self.tax_mode_var.get().strip().lower()
        if mode not in {"detailed", "effective"}:
            mode = "detailed"
        effective_rate = parse_float(self.effective_tax_rate_var.get(), "Effective tax rate")
        fica = parse_float(self.fica_rate_var.get(), "FICA rate")
        state = parse_float(self.state_tax_rate_var.get(), "State tax rate")
        std_deduction = parse_float(self.std_deduction_var.get(), "Standard deduction")
        for name, val in [("Effective tax rate", effective_rate), ("FICA rate", fica), ("State tax rate", state)]:
            if val < 0:
                raise ValueError(f"{name} must be >= 0.")
        if std_deduction < 0:
            raise ValueError("Standard deduction must be >= 0.")

        brackets = []
        for item in self.tax_brackets_tree.get_children():
            limit_text, rate_text = self.tax_brackets_tree.item(item, "values")
            limit_text = str(limit_text).strip().replace(",", "")
            rate_text = str(rate_text).strip()
            limit = None if limit_text == "" else float(limit_text)
            rate = float(rate_text)
            brackets.append({"limit": limit, "rate": rate})
        if not brackets:
            brackets = default_tax_settings()["federal_brackets_single"]

        return normalize_tax_settings({
            "mode": mode,
            "effective_tax_rate": effective_rate,
            "fica_rate": fica,
            "state_tax_rate": state,
            "standard_deduction_single": std_deduction,
            "federal_brackets_single": brackets,
        })

    def refresh_person_details(self):
        person = self.get_selected_person()
        # incomes
        for item in self.income_tree.get_children():
            self.income_tree.delete(item)
        for item in self.account_tree.get_children():
            self.account_tree.delete(item)
        if not person:
            return
        for i, inc in enumerate(person.get("income_sources", [])):
            self.income_tree.insert("", "end", iid=str(i), values=(
                inc.get("name", ""),
                fmt_money(inc.get("annual_income", 0.0)),
                inc.get("start_date", ""),
                inc.get("end_date") or "",
            ))
        for i, acc in enumerate(person.get("accounts", [])):
            self.account_tree.insert("", "end", iid=str(i), values=(
                acc.get("name", ""),
                acc.get("account_type", ""),
                fmt_money(acc.get("balance", 0.0)),
                "Yes" if acc.get("is_liquid", True) else "No",
                fmt_money(acc.get("contribution_amount", 0.0)),
                acc.get("contribution_frequency_days", 0),
                acc.get("employer_match_pct", 0.0),
            ))
        # Show pre-tax in contribution column as suffix
        for i, acc in enumerate(person.get("accounts", [])):
            if acc.get("is_pre_tax", False) or acc.get("account_type") == "401k":
                item = self.account_tree.get_children()[i]
                vals = list(self.account_tree.item(item, "values"))
                vals[4] = f"{vals[4]} (pre-tax)"
                self.account_tree.item(item, values=vals)

    def refresh_expenses_tree(self):
        for item in self.expense_tree.get_children():
            self.expense_tree.delete(item)
        for i, exp in enumerate(self.config["expenses"]):
            self.expense_tree.insert("", "end", iid=str(i), values=(
                exp.get("name", ""),
                fmt_money(exp.get("value", 0.0)),
                exp.get("start_date", ""),
                exp.get("end_date") or "",
                exp.get("frequency_days", ""),
                ("Yes" if exp.get("adjusts_with_inflation", True) else "No") + (" (pre-tax)" if exp.get("is_pre_tax", False) else ""),
            ))

    def refresh_summary(self):
        cfg = self.config
        s = cfg["scenario"]
        m = cfg["market"]
        lines = []
        lines.append(f"Simulation: {s.get('name', '')}")
        lines.append(f"Date range: {s.get('start_date', '')} to {s.get('end_date', '')}")
        lines.append("")
        lines.append("Market assumptions:")
        lines.append(f"  Inflation: {m.get('inflation_rate', 0)}")
        lines.append(f"  HYSA:      {m.get('hysa_rate', 0)}")
        lines.append(f"  Stocks:    {m.get('stock_market_rate', 0)}")
        lines.append("")
        t = normalize_tax_settings(cfg.get("tax_settings"))
        lines.append("Tax settings:")
        lines.append(f"  Mode: {t.get('mode')}")
        if t.get("mode") == "effective":
            lines.append(f"  Effective tax rate: {t.get('effective_tax_rate')}")
        else:
            lines.append(f"  FICA rate: {t.get('fica_rate')}")
            lines.append(f"  State tax rate: {t.get('state_tax_rate')}")
            lines.append(f"  Single standard deduction: {fmt_money(t.get('standard_deduction_single', 0.0))}")
            lines.append("  Federal brackets (single):")
            for b in t.get("federal_brackets_single", []):
                lim = b.get("limit")
                lim_text = "and up" if lim is None else f"up to {fmt_money(lim)}"
                lines.append(f"    - {lim_text} @ {float(b.get('rate', 0.0)):.2%}")
        lines.append("")
        lines.append(f"People ({len(cfg['people'])}):")
        if not cfg["people"]:
            lines.append("  (none)")
        for p in cfg["people"]:
            status = PersonDialog.STATUS_LABELS[normalize_filing_status(p.get("filing_status"))]
            spouse = f", spouse {p.get('spouse_name')}" if p.get("spouse_name") else ""
            lines.append(f"  - {p.get('name','')} (age {p.get('age','')}, retire {p.get('retirement_date') or 'N/A'}, {status}{spouse})")
            lines.append(f"      Income sources: {len(p.get('income_sources', []))}, Accounts: {len(p.get('accounts', []))}")
            total_bal = sum(float(a.get('balance', 0.0) or 0.0) for a in p.get('accounts', []))
            lines.append(f"      Starting account total: {fmt_money(total_bal)}")
        lines.append("")
        lines.append(f"Expenses ({len(cfg['expenses'])}):")
        if not cfg["expenses"]:
            lines.append("  (none)")
        else:
            total = sum(float(e.get('value', 0.0) or 0.0) for e in cfg['expenses'])
            lines.append(f"  Total nominal expense amount entries: {fmt_money(total)} (not annualized)")
            for e in cfg["expenses"][:12]:
                lines.append(f"  - {e.get('name','')}: {fmt_money(e.get('value',0.0))} every {e.get('frequency_days','?')} days")
            if len(cfg["expenses"]) > 12:
                lines.append(f"  ... and {len(cfg['expenses']) - 12} more")

        self.summary_text.configure(state="normal")
        self.summary_text.delete("1.0", "end")
        self.summary_text.insert("1.0", "\n".join(lines))
        self.summary_text.configure(state="disabled")

    def refresh_result_cards(self, final_liquid=None, final_total=None):
        self.result_vars["people"].set(str(len(self.config["people"])))
        self.result_vars["expenses"].set(str(len(self.config["expenses"])))
        if final_liquid is not None:
            self.result_vars["final_liquid"].set(fmt_money(final_liquid))
        if final_total is not None:
            self.result_vars["final_total"].set(fmt_money(final_total))

    def load_baseline_test(self):
        """Show a picker for BaselineTest_*.json configs in the configs/ folder."""
        config_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "configs")
        if not os.path.isdir(config_dir):
            messagebox.showinfo("No configs folder", f"Configs folder not found:\n{config_dir}", parent=self)
            return
        files = sorted([f for f in os.listdir(config_dir) if f.lower().startswith("baselinetest_") and f.lower().endswith(".json")])
        if not files:
            messagebox.showinfo("No baseline tests", "No BaselineTest_*.json files were found in the configs folder.", parent=self)
            return

        dlg = tk.Toplevel(self)
        dlg.title("Load Baseline Test")
        dlg.transient(self)
        dlg.grab_set()
        dlg.geometry("760x440")
        dlg.minsize(620, 340)

        frm = ttk.Frame(dlg, padding=10)
        frm.pack(fill="both", expand=True)
        ttk.Label(frm, text="Select a baseline test config:").pack(anchor="w")

        list_frame = ttk.Frame(frm)
        list_frame.pack(fill="both", expand=True, pady=(8, 8))
        lb = tk.Listbox(list_frame, activestyle="dotbox")
        lb.pack(side="left", fill="both", expand=True)
        scroll = ttk.Scrollbar(list_frame, orient="vertical", command=lb.yview)
        scroll.pack(side="right", fill="y")
        lb.configure(yscrollcommand=scroll.set)

        desc_var = tk.StringVar(value="")
        ttk.Label(frm, text="Description:").pack(anchor="w")
        desc_lbl = ttk.Label(frm, textvariable=desc_var, wraplength=700, justify="left")
        desc_lbl.pack(anchor="w", fill="x", pady=(2, 8))

        meta = []
        for fname in files:
            path = os.path.join(config_dir, fname)
            desc = ""
            try:
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                desc = data.get("description") or data.get("config", {}).get("scenario", {}).get("name", "")
            except Exception:
                desc = "(Could not read file)"
            meta.append((fname, path, desc))
            lb.insert("end", fname)

        def on_select(_evt=None):
            sel = lb.curselection()
            if not sel:
                desc_var.set("")
                return
            desc_var.set(meta[sel[0]][2] or "")

        def do_load():
            sel = lb.curselection()
            if not sel:
                messagebox.showinfo("Select a test", "Please select a baseline test config.", parent=dlg)
                return
            fname, path, _desc = meta[sel[0]]
            try:
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                cfg = data.get("config", data)
                self._validate_loaded_config(cfg)
                self.config = cfg
                exp_path = data.get("expense_file")
                if exp_path:
                    # Resolve relative paths relative to project dir
                    if not os.path.isabs(exp_path):
                        candidate = os.path.join(os.path.dirname(os.path.abspath(__file__)), exp_path)
                        exp_path = candidate if os.path.exists(candidate) else exp_path
                    self.current_expense_path.set(exp_path)
                self.current_scenario = None
                self.clear_output()
                self.refresh_all()
                self.result_vars["final_liquid"].set("$0.00")
                self.result_vars["final_total"].set("$0.00")
                self.set_status(f"Loaded baseline test: {fname}")
                self.append_output(f"Loaded baseline test config: {fname}")
                if data.get("description"):
                    self.append_output(f"Description: {data['description']}")
                if data.get("expected"):
                    self.append_output("Expected:")
                    exp = data["expected"]
                    if isinstance(exp, list):
                        for line in exp:
                            self.append_output(f"  - {line}")
                    else:
                        self.append_output(f"  {exp}")
                dlg.destroy()
            except Exception as e:
                messagebox.showerror("Load failed", f"Could not load baseline test:\n{e}", parent=dlg)

        lb.bind("<<ListboxSelect>>", on_select)
        lb.bind("<Double-Button-1>", lambda e: do_load())
        if files:
            lb.selection_set(0)
            on_select()

        btns = ttk.Frame(frm)
        btns.pack(fill="x")
        ttk.Button(btns, text="Load", command=do_load).pack(side="right")
        ttk.Button(btns, text="Cancel", command=dlg.destroy).pack(side="right", padx=(0, 8))


    # ---------------------- simulation config actions ----------------------
    def apply_sim_market_settings(self):
        try:
            name = self.sim_name_var.get().strip() or "Household Simulation"
            start_date = parse_date_str(self.sim_start_var.get(), "Start date")
            end_date = parse_date_str(self.sim_end_var.get(), "End date")
            if datetime.strptime(end_date, "%Y-%m-%d") < datetime.strptime(start_date, "%Y-%m-%d"):
                raise ValueError("End date must be on or after start date.")
            inflation = parse_float(self.inflation_var.get(), "Inflation rate")
            hysa = parse_float(self.hysa_var.get(), "HYSA rate")
            stock = parse_float(self.stock_var.get(), "Stock market rate")
            tax_settings = self._collect_tax_settings_from_ui()
            self.config["scenario"] = {"name": name, "start_date": start_date, "end_date": end_date}
            self.config["market"] = {
                "inflation_rate": inflation,
                "hysa_rate": hysa,
                "stock_market_rate": stock,
            }
            self.config["tax_settings"] = tax_settings
            self.refresh_tax_settings_ui()
            self.refresh_summary()
            self.set_status("Simulation/market/tax settings updated.")
        except ValueError as e:
            messagebox.showerror("Invalid settings", str(e), parent=self)

    def new_simulation(self):
        if not messagebox.askyesno("New Simulation", "Reset the current simulation configuration?", parent=self):
            return
        self.config = self.default_config()
        self.current_scenario = None
        self.clear_output()
        self.refresh_all()
        self.result_vars["final_liquid"].set("$0.00")
        self.result_vars["final_total"].set("$0.00")
        self.set_status("New simulation created.")

    def save_config_json(self):
        # Sync current form values first
        try:
            self.apply_sim_market_settings()
        except Exception:
            # apply_sim_market_settings already shows error; stop save
            # but only stop if invalid
            try:
                parse_date_str(self.sim_start_var.get(), "Start date")
                parse_date_str(self.sim_end_var.get(), "End date")
                parse_float(self.inflation_var.get(), "Inflation rate")
                parse_float(self.hysa_var.get(), "HYSA rate")
                parse_float(self.stock_var.get(), "Stock market rate")
            except Exception:
                return
        path = filedialog.asksaveasfilename(
            title="Save simulation config",
            defaultextension=".json",
            filetypes=[("JSON files", "*.json"), ("All files", "*.*")],
        )
        if not path:
            return
        data = {
            "version": 2,
            "saved_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "config": self.config,
            "expense_file": self.current_expense_path.get().strip(),
        }
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
        self.set_status(f"Saved config to {path}")

    def load_config_json(self):
        path = filedialog.askopenfilename(
            title="Load simulation config",
            filetypes=[("JSON files", "*.json"), ("All files", "*.*")],
        )
        if not path:
            return
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            cfg = data.get("config", data)  # support raw config too
            self._validate_loaded_config(cfg)
            self.config = cfg
            exp_path = data.get("expense_file")
            if exp_path:
                self.current_expense_path.set(exp_path)
            self.current_scenario = None
            self.clear_output()
            self.refresh_all()
            self.result_vars["final_liquid"].set("$0.00")
            self.result_vars["final_total"].set("$0.00")
            self.set_status(f"Loaded config from {path}")
        except Exception as e:
            messagebox.showerror("Load failed", f"Could not load config:\n{e}", parent=self)

    def _validate_loaded_config(self, cfg):
        if not isinstance(cfg, dict):
            raise ValueError("Config file format is invalid.")
        for key in ["scenario", "market", "people", "expenses"]:
            if key not in cfg:
                raise ValueError(f"Missing '{key}' in config.")
        if not isinstance(cfg["people"], list) or not isinstance(cfg["expenses"], list):
            raise ValueError("People and expenses must be lists.")
        # Normalize missing nested keys
        for p in cfg["people"]:
            p.setdefault("income_sources", [])
            p.setdefault("accounts", [])
            p.setdefault("retirement_date", None)
            p["filing_status"] = normalize_filing_status(p.get("filing_status"))
            p.setdefault("spouse_name", None)
            for a in p["accounts"]:
                a.setdefault("is_pre_tax", a.get("account_type") == "401k")
        for e in cfg["expenses"]:
            e.setdefault("is_pre_tax", False)

    # ---------------------- people/actions ----------------------
    def _other_people(self, exclude_index=None):
        return [
            p.get("name", "")
            for i, p in enumerate(self.config["people"])
            if i != exclude_index and str(p.get("name", "")).strip()
        ]

    def _sync_spouse_filing_status(self, old_person, new_person):
        """Keep both sides of a joint filing choice consistent."""
        name = new_person.get("name")
        old_status = normalize_filing_status((old_person or {}).get("filing_status"))
        old_spouse = str((old_person or {}).get("spouse_name") or "").strip()
        new_status = normalize_filing_status(new_person.get("filing_status"))
        new_spouse = str(new_person.get("spouse_name") or "").strip()

        if old_status == PersonDialog.STATUS_JOINT and old_spouse and old_spouse != new_spouse:
            for p in self.config["people"]:
                if p is new_person:
                    continue
                if p.get("name") == old_spouse and p.get("spouse_name") == name:
                    p["filing_status"] = PersonDialog.STATUS_SINGLE
                    p["spouse_name"] = None

        if new_status == PersonDialog.STATUS_JOINT and new_spouse:
            for p in self.config["people"]:
                if p is new_person:
                    continue
                if p.get("name") == new_spouse:
                    p["filing_status"] = PersonDialog.STATUS_JOINT
                    p["spouse_name"] = name

    def add_person(self):
        dlg = PersonDialog(self, "Add Person", other_people=self._other_people())
        result = dlg.show()
        if not result:
            return
        self.config["people"].append(result)
        self._sync_spouse_filing_status(None, result)
        self.refresh_people_tree()
        self.refresh_summary()
        self.refresh_result_cards()
        self.set_status(f"Added person: {result['name']}")

    def edit_person(self):
        idx = self.selected_person_index()
        if idx is None:
            messagebox.showinfo("Select person", "Select a person to edit.", parent=self)
            return
        person = self.config["people"][idx]
        old_person = dict(person)
        dlg = PersonDialog(
            self, "Edit Person", person=person,
            other_people=self._other_people(exclude_index=idx),
        )
        result = dlg.show()
        if not result:
            return
        self.config["people"][idx] = result
        self._sync_spouse_filing_status(old_person, result)
        self.refresh_people_tree()
        # keep selection
        self.people_tree.selection_set(str(idx))
        self.people_tree.focus(str(idx))
        self.refresh_person_details()
        self.refresh_summary()
        self.set_status(f"Updated person: {result['name']}")

    def delete_person(self):
        idx = self.selected_person_index()
        if idx is None:
            messagebox.showinfo("Select person", "Select a person to delete.", parent=self)
            return
        person = self.config["people"][idx]
        if not messagebox.askyesno("Delete Person", f"Delete '{person.get('name','')}' and all their incomes/accounts?", parent=self):
            return
        deleted_name = person.get("name")
        del self.config["people"][idx]
        for remaining in self.config["people"]:
            if remaining.get("spouse_name") == deleted_name:
                remaining["filing_status"] = PersonDialog.STATUS_SINGLE
                remaining["spouse_name"] = None
        self.refresh_people_tree()
        self.refresh_summary()
        self.refresh_result_cards()
        self.set_status("Person deleted.")

    # ---------------------- income actions ----------------------
    def add_income(self):
        person = self.get_selected_person()
        if not person:
            messagebox.showinfo("Select person", "Select a person first.", parent=self)
            return
        dlg = IncomeDialog(self, "Add Income Source")
        result = dlg.show()
        if not result:
            return
        person.setdefault("income_sources", []).append(result)
        self.refresh_person_details()
        self.refresh_summary()
        self.set_status("Income source added.")

    def edit_income(self):
        person = self.get_selected_person()
        idx = self.selected_income_index()
        if not person or idx is None:
            messagebox.showinfo("Select income", "Select an income source to edit.", parent=self)
            return
        dlg = IncomeDialog(self, "Edit Income Source", income=person["income_sources"][idx])
        result = dlg.show()
        if not result:
            return
        person["income_sources"][idx] = result
        self.refresh_person_details()
        self.refresh_summary()
        self.set_status("Income source updated.")

    def delete_income(self):
        person = self.get_selected_person()
        idx = self.selected_income_index()
        if not person or idx is None:
            messagebox.showinfo("Select income", "Select an income source to delete.", parent=self)
            return
        if not messagebox.askyesno("Delete Income", "Delete the selected income source?", parent=self):
            return
        del person["income_sources"][idx]
        self.refresh_person_details()
        self.refresh_summary()
        self.set_status("Income source deleted.")

    # ---------------------- account actions ----------------------
    def add_account(self):
        person = self.get_selected_person()
        if not person:
            messagebox.showinfo("Select person", "Select a person first.", parent=self)
            return
        dlg = AccountDialog(self, "Add Account")
        result = dlg.show()
        if not result:
            return
        person.setdefault("accounts", []).append(result)
        self.refresh_person_details()
        self.refresh_summary()
        self.set_status("Account added.")

    def edit_account(self):
        person = self.get_selected_person()
        idx = self.selected_account_index()
        if not person or idx is None:
            messagebox.showinfo("Select account", "Select an account to edit.", parent=self)
            return
        dlg = AccountDialog(self, "Edit Account", account=person["accounts"][idx])
        result = dlg.show()
        if not result:
            return
        person["accounts"][idx] = result
        self.refresh_person_details()
        self.refresh_summary()
        self.set_status("Account updated.")

    def delete_account(self):
        person = self.get_selected_person()
        idx = self.selected_account_index()
        if not person or idx is None:
            messagebox.showinfo("Select account", "Select an account to delete.", parent=self)
            return
        if not messagebox.askyesno("Delete Account", "Delete the selected account?", parent=self):
            return
        del person["accounts"][idx]
        self.refresh_person_details()
        self.refresh_summary()
        self.set_status("Account deleted.")

    # ---------------------- expense actions ----------------------
    def browse_expense_file(self):
        path = filedialog.askopenfilename(
            title="Select expenses Excel file",
            filetypes=[("Excel files", "*.xlsx *.xls"), ("All files", "*.*")],
        )
        if path:
            self.current_expense_path.set(path)

    def load_expenses(self):
        path = self.current_expense_path.get().strip()
        if not path:
            messagebox.showinfo("No file", "Enter or browse to an expenses Excel file first.", parent=self)
            return
        if not os.path.exists(path):
            messagebox.showerror("File not found", f"Expense file not found:\n{path}", parent=self)
            return
        try:
            self.load_expenses_from_path(path, quiet=False)
        except Exception as e:
            messagebox.showerror("Load failed", f"Could not load expenses:\n{e}", parent=self)

    def load_expenses_from_path(self, path, quiet=False):
        em = ExpenseManager(path)
        expenses = []
        for exp in em.expenses:
            expenses.append({
                "name": exp.get("name", ""),
                "value": float(exp.get("value", 0.0)),
                "start_date": ExpenseManager._fmt_date(exp.get("start_date")) or datetime.today().strftime("%Y-%m-%d"),
                "end_date": ExpenseManager._fmt_date(exp.get("end_date")) or None,
                "frequency_days": int(exp.get("frequency_days", 30)),
                "adjusts_with_inflation": bool(exp.get("adjusts_with_inflation", True)),
                "is_pre_tax": bool(exp.get("is_pre_tax", False)),
            })
        self.config["expenses"] = expenses
        self.refresh_expenses_tree()
        self.refresh_summary()
        self.refresh_result_cards()
        if not quiet:
            self.set_status(f"Loaded {len(expenses)} expenses from {path}")

    def save_expenses(self):
        path = self.current_expense_path.get().strip()
        if not path:
            path = filedialog.asksaveasfilename(
                title="Save expenses Excel file",
                defaultextension=".xlsx",
                filetypes=[("Excel files", "*.xlsx"), ("All files", "*.*")],
            )
            if not path:
                return
            self.current_expense_path.set(path)
        try:
            em = ExpenseManager()
            em.expenses = self._expense_dicts_to_manager_format(self.config["expenses"])
            em.save_expenses_to_excel(path)
            self.set_status(f"Saved {len(em.expenses)} expenses to {path}")
        except Exception as e:
            messagebox.showerror("Save failed", f"Could not save expenses:\n{e}", parent=self)

    def load_sample_expenses(self):
        sample = [
            {"name": "Mortgage", "value": 1800.0, "start_date": "2026-01-01", "end_date": "2056-01-01", "frequency_days": 30, "adjusts_with_inflation": False, "is_pre_tax": False},
            {"name": "Groceries", "value": 900.0, "start_date": "2026-01-01", "end_date": None, "frequency_days": 30, "adjusts_with_inflation": True, "is_pre_tax": False},
            {"name": "Utilities", "value": 250.0, "start_date": "2026-01-01", "end_date": None, "frequency_days": 30, "adjusts_with_inflation": True, "is_pre_tax": False},
            {"name": "Car Insurance", "value": 150.0, "start_date": "2026-01-01", "end_date": None, "frequency_days": 30, "adjusts_with_inflation": True, "is_pre_tax": False},
        ]
        self.config["expenses"] = sample
        self.refresh_expenses_tree()
        self.refresh_summary()
        self.refresh_result_cards()
        self.set_status("Loaded sample expenses (not saved to file yet).")

    def add_expense(self):
        dlg = ExpenseDialog(self, "Add Expense")
        result = dlg.show()
        if not result:
            return
        self.config["expenses"].append(result)
        self.refresh_expenses_tree()
        self.refresh_summary()
        self.refresh_result_cards()
        self.set_status("Expense added.")

    def edit_expense(self):
        idx = self.selected_expense_index()
        if idx is None:
            messagebox.showinfo("Select expense", "Select an expense to edit.", parent=self)
            return
        dlg = ExpenseDialog(self, "Edit Expense", expense=self.config["expenses"][idx])
        result = dlg.show()
        if not result:
            return
        self.config["expenses"][idx] = result
        self.refresh_expenses_tree()
        self.refresh_summary()
        self.set_status("Expense updated.")

    def delete_expense(self):
        idx = self.selected_expense_index()
        if idx is None:
            messagebox.showinfo("Select expense", "Select an expense to delete.", parent=self)
            return
        if not messagebox.askyesno("Delete Expense", "Delete the selected expense?", parent=self):
            return
        del self.config["expenses"][idx]
        self.refresh_expenses_tree()
        self.refresh_summary()
        self.refresh_result_cards()
        self.set_status("Expense deleted.")

    def _expense_dicts_to_manager_format(self, expenses):
        out = []
        for e in expenses:
            out.append({
                "name": e.get("name", ""),
                "value": float(e.get("value", 0.0)),
                "start_date": pd.Timestamp(parse_date_str(e.get("start_date"), "Expense start date")),
                "end_date": pd.Timestamp(parse_date_str(e.get("end_date"), "Expense end date", allow_blank=True)) if e.get("end_date") else None,
                "frequency_days": int(e.get("frequency_days", 30)),
                "adjusts_with_inflation": bool(e.get("adjusts_with_inflation", True)),
                "is_pre_tax": bool(e.get("is_pre_tax", False)),
            })
        return out

    # ---------------------- simulation run / plots ----------------------
    def build_simulation_objects(
        self,
        market_variation=None,
        emergency_expense=None,
        rng=None,
        verbose=True,
        history_sample="daily",
        record_ledgers=True,
        record_account_series=True,
    ):
        # Validate/sync settings from form
        name = self.sim_name_var.get().strip() or "Household Simulation"
        start_date = parse_date_str(self.sim_start_var.get(), "Start date")
        end_date = parse_date_str(self.sim_end_var.get(), "End date")
        if datetime.strptime(end_date, "%Y-%m-%d") < datetime.strptime(start_date, "%Y-%m-%d"):
            raise ValueError("End date must be on or after start date.")

        inflation = parse_float(self.inflation_var.get(), "Inflation rate")
        hysa = parse_float(self.hysa_var.get(), "HYSA rate")
        stock = parse_float(self.stock_var.get(), "Stock market rate")
        tax_settings = self._collect_tax_settings_from_ui()
        market = Market(inflation_rate=inflation, hysa_rate=hysa, stock_market_rate=stock)

        # Update stored config with current form values
        self.config["scenario"] = {"name": name, "start_date": start_date, "end_date": end_date}
        self.config["market"] = {"inflation_rate": inflation, "hysa_rate": hysa, "stock_market_rate": stock}
        self.config["tax_settings"] = tax_settings

        household = Household(name=name)
        if not self.config["people"]:
            raise ValueError("Add at least one person before running the simulation.")

        for p_cfg in self.config["people"]:
            p_name = str(p_cfg.get("name", "")).strip()
            if not p_name:
                raise ValueError("Every person must have a name.")
            age = parse_float(p_cfg.get("age", 0), f"Age for {p_name}")
            retirement = parse_date_str(p_cfg.get("retirement_date"), f"Retirement date for {p_name}", allow_blank=True)
            filing_status = normalize_filing_status(p_cfg.get("filing_status"))
            spouse_name = str(p_cfg.get("spouse_name") or "").strip() or None
            if filing_status == PersonDialog.STATUS_JOINT and not spouse_name:
                raise ValueError(f"Select a spouse for '{p_name}' (Married Filing Jointly).")
            person = Person(
                name=p_name,
                age=age,
                retirement_date=retirement,
                filing_status=filing_status,
                spouse_name=spouse_name,
            )

            for inc in p_cfg.get("income_sources", []):
                iname = str(inc.get("name", "")).strip() or "Income"
                annual = parse_float(inc.get("annual_income", 0.0), f"Annual income for {iname}")
                sdate = parse_date_str(inc.get("start_date"), f"Income start date for {iname}")
                edate = parse_date_str(inc.get("end_date"), f"Income end date for {iname}", allow_blank=True)
                person.add_income_source(IncomeSource(iname, annual, sdate, edate))

            if not p_cfg.get("accounts"):
                raise ValueError(f"Person '{p_name}' must have at least one account (include a checking account for paychecks/contributions).")

            has_checking = False
            for acc in p_cfg.get("accounts", []):
                aname = str(acc.get("name", "")).strip() or "Account"
                atype = str(acc.get("account_type", "checking")).strip()
                bal = parse_float(acc.get("balance", 0.0), f"Balance for {aname}")
                is_liquid = bool(acc.get("is_liquid", True))
                contrib = parse_float(acc.get("contribution_amount", 0.0), f"Contribution amount for {aname}")
                freq = parse_int(acc.get("contribution_frequency_days", 14), f"Contribution frequency for {aname}")
                match = parse_float(acc.get("employer_match_pct", 0.0), f"Employer match for {aname}")
                pre_tax = bool(acc.get("is_pre_tax", atype == "401k"))
                person.add_account(Account(
                    name=aname,
                    account_type=atype,
                    balance=bal,
                    is_liquid=is_liquid,
                    contribution_amount=contrib,
                    contribution_frequency_days=freq,
                    employer_match_pct=match,
                    is_pre_tax=pre_tax,
                ))
                if atype == "checking":
                    has_checking = True

            if not has_checking:
                # Not strictly required by engine, but strongly recommended; warn only.
                pass

            household.add_person(person)

        people_by_name = {p.name: p for p in household.people}
        for person in household.people:
            if not person.is_married_filing_jointly:
                continue
            spouse = people_by_name.get(person.spouse_name)
            if (
                spouse is None
                or spouse is person
                or not spouse.is_married_filing_jointly
                or spouse.spouse_name != person.name
            ):
                raise ValueError(
                    f"'{person.name}' is set to Married Filing Jointly but "
                    f"'{person.spouse_name or 'the selected spouse'}' is not available "
                    "as a joint filer. Edit both people and select each other."
                )

        # Build expenses manager in-memory
        em = ExpenseManager()
        em.expenses = self._expense_dicts_to_manager_format(self.config["expenses"])
        household.set_expense_manager(em)

        scenario = Scenario(
            household=household,
            start_date=start_date,
            end_date=end_date,
            market=market,
            tax_settings=tax_settings,
            market_variation=market_variation,
            emergency_expense=emergency_expense,
            rng=rng,
            verbose=verbose,
            history_sample=history_sample,
            record_ledgers=record_ledgers,
            record_account_series=record_account_series,
        )
        return scenario

    def run_simulation(self):
        try:
            self.set_status("Running simulation...")
            self.update_idletasks()
            scenario = self.build_simulation_objects()

            # Capture warnings printed by model by temporarily collecting into output manually is non-trivial;
            # we keep UI responsive enough for this project by running directly and surfacing completion/errors.
            scenario.run_simulation()
            self.current_scenario = scenario

            # Results
            final_liquid = scenario.history_liquid_nw[-1] if scenario.history_liquid_nw else 0.0
            final_total = scenario.history_total_nw[-1] if scenario.history_total_nw else 0.0
            start_liquid = scenario.history_liquid_nw[0] if scenario.history_liquid_nw else 0.0
            start_total = scenario.history_total_nw[0] if scenario.history_total_nw else 0.0

            self.clear_output()
            self.append_output(f"Simulation '{self.config['scenario']['name']}' completed.")
            self.append_output(f"Range: {self.config['scenario']['start_date']} to {self.config['scenario']['end_date']}")
            self.append_output("")
            self.append_output("Market:")
            m = self.config["market"]
            self.append_output(f"  Inflation={m['inflation_rate']}  HYSA={m['hysa_rate']}  Stocks={m['stock_market_rate']}")
            t = normalize_tax_settings(self.config.get("tax_settings"))
            if t["mode"] == "effective":
                self.append_output(f"  Taxes: effective rate={t['effective_tax_rate']}")
            else:
                self.append_output(
                    f"  Taxes: detailed (FICA={t['fica_rate']}, State={t['state_tax_rate']}, "
                    f"StdDeduction(single)={t['standard_deduction_single']}, Brackets={len(t['federal_brackets_single'])})"
                )
            self.append_output("")
            self.append_output("Household results (real 2026 dollars):")
            self.append_output(f"  Starting liquid net worth: {fmt_money(start_liquid)}")
            self.append_output(f"  Starting total net worth:  {fmt_money(start_total)}")
            self.append_output(f"  Final liquid net worth:    {fmt_money(final_liquid)}")
            self.append_output(f"  Final total net worth:     {fmt_money(final_total)}")
            self.append_output(f"  Change (total):            {fmt_money(final_total - start_total)}")
            self.append_output("")

            # Per-person final account breakdown (nominal balances at end of run)
            self.append_output("Final account balances by person (nominal, end of simulation):")
            for person in scenario.household.people:
                status = PersonDialog.STATUS_LABELS[normalize_filing_status(person.filing_status)]
                spouse = f", spouse {person.spouse_name}" if person.spouse_name else ""
                self.append_output(f"  {person.name} (age {person.age:.1f}, {status}{spouse}, total {fmt_money(person.get_total_net_worth())}):")
                for acc in person.accounts:
                    self.append_output(f"    - {acc.name} [{acc.account_type}] {fmt_money(acc.balance)}")

            # Income/expense/deduction totals over full range
            total_income = sum(r["amount"] for r in scenario.daily_income_records)
            total_expenses = sum(r["amount"] for r in scenario.daily_expense_records)
            total_taxable = sum(
                r.get("taxable_gross", r["amount"]) for r in scenario.daily_income_records
            )
            total_taxes = sum(
                r.get("taxes_withheld", 0.0) for r in scenario.daily_income_records
            )
            total_net_deposit = sum(
                r.get("net_deposit", 0.0) for r in scenario.daily_income_records
            )
            total_account_contrib = sum(
                r["amount"] for r in scenario.payroll_deduction_records
                if r.get("kind") == "account_contribution"
            )
            total_pretax_expenses = sum(
                r["amount"] for r in scenario.payroll_deduction_records
                if r.get("kind") == "pre_tax_expense"
            )
            self.append_output("")
            self.append_output("Cumulative totals over simulation range (nominal transaction amounts as recorded):")
            self.append_output(f"  Total gross income recorded:          {fmt_money(total_income)}")
            self.append_output(f"  Pre-tax account contributions:        {fmt_money(total_account_contrib)}")
            self.append_output(f"  Pre-tax expenses:                     {fmt_money(total_pretax_expenses)}")
            self.append_output(f"  Taxable wages after pre-tax items:    {fmt_money(total_taxable)}")
            self.append_output(f"  Taxes withheld:                       {fmt_money(total_taxes)}")
            self.append_output(f"  Net pay deposited to checking:        {fmt_money(total_net_deposit)}")
            self.append_output(f"  Total expenses paid:                  {fmt_money(total_expenses)}")

            self.refresh_result_cards(final_liquid=final_liquid, final_total=final_total)
            self.refresh_summary()
            self.set_status("Simulation completed.")
        except Exception as e:
            self.set_status("Simulation failed.")
            traceback.print_exc()
            messagebox.showerror("Simulation error", f"{e}", parent=self)

    def use_full_chart_range(self):
        self.chart_start_var.set(self.sim_start_var.get().strip())
        self.chart_end_var.set(self.sim_end_var.get().strip())

    def plot_net_worth(self):
        if not self.current_scenario or not self.current_scenario.history_dates:
            messagebox.showinfo("No results", "Run a simulation first.", parent=self)
            return
        try:
            start = self.chart_start_var.get().strip() or None
            end = self.chart_end_var.get().strip() or None
            if start:
                start = parse_date_str(start, "Chart range start")
                self.chart_start_var.set(start)
            if end:
                end = parse_date_str(end, "Chart range end")
                self.chart_end_var.set(end)
            self.current_scenario.plot_net_worth(range_start=start, range_end=end)
            self.set_status("Net worth chart displayed.")
        except Exception as e:
            messagebox.showerror("Plot error", str(e), parent=self)

    def plot_income_vs_expenses(self):
        if not self.current_scenario:
            messagebox.showinfo("No results", "Run a simulation first.", parent=self)
            return
        try:
            start = self.chart_start_var.get().strip() or None
            end = self.chart_end_var.get().strip() or None
            # Validate if provided
            if start:
                start = parse_date_str(start, "Chart range start")
                self.chart_start_var.set(start)
            if end:
                end = parse_date_str(end, "Chart range end")
                self.chart_end_var.set(end)
            self.current_scenario.plot_income_vs_expenses_bar(range_start=start, range_end=end)
            self.set_status("Post-tax income vs expenses chart displayed.")
        except Exception as e:
            messagebox.showerror("Plot error", str(e), parent=self)

    def plot_expenses_over_time(self):
        scenario = self.current_scenario
        try:
            if not scenario:
                # Build a scenario object (no simulation run required) so configured expenses can be plotted.
                scenario = self.build_simulation_objects()
            start = self.chart_start_var.get().strip() or None
            end = self.chart_end_var.get().strip() or None
            if start:
                start = parse_date_str(start, "Chart range start")
                self.chart_start_var.set(start)
            if end:
                end = parse_date_str(end, "Chart range end")
                self.chart_end_var.set(end)
            freq = (self.expense_plot_freq_var.get() or "daily").strip().lower()
            scenario.plot_expenses_over_time(range_start=start, range_end=end, frequency=freq)
            self.set_status(f"Expenses vs time chart displayed ({freq}).")
        except Exception as e:
            messagebox.showerror("Plot error", str(e), parent=self)

    def open_account_plot_dialog(self):
        scenario = self.current_scenario
        if not scenario or not scenario.history_dates:
            messagebox.showinfo("No results", "Run a simulation first.", parent=self)
            return
        if not getattr(scenario, "account_series", None):
            messagebox.showinfo("No account data", "No per-account history was recorded for this simulation. Run the simulation again.", parent=self)
            return

        dlg = tk.Toplevel(self)
        dlg.title("Plot Account Balances")
        dlg.transient(self)
        dlg.grab_set()
        dlg.geometry("860x580")
        dlg.minsize(700, 480)

        frm = ttk.Frame(dlg, padding=10)
        frm.pack(fill="both", expand=True)
        frm.columnconfigure(0, weight=1)
        frm.rowconfigure(2, weight=1)

        ttk.Label(frm, text="Select people/accounts to plot (real 2026 dollars):").grid(row=0, column=0, sticky="w")

        top = ttk.Frame(frm)
        top.grid(row=1, column=0, sticky="ew", pady=(8, 6))
        ttk.Button(top, text="Select All", command=lambda: set_all(True)).pack(side="left")
        ttk.Button(top, text="Select None", command=lambda: set_all(False)).pack(side="left", padx=6)

        canvas_wrap = ttk.Frame(frm)
        canvas_wrap.grid(row=2, column=0, sticky="nsew")
        canvas_wrap.columnconfigure(0, weight=1)
        canvas_wrap.rowconfigure(0, weight=1)
        canvas = tk.Canvas(canvas_wrap, highlightthickness=0)
        vsb = ttk.Scrollbar(canvas_wrap, orient="vertical", command=canvas.yview)
        canvas.configure(yscrollcommand=vsb.set)
        canvas.grid(row=0, column=0, sticky="nsew")
        vsb.grid(row=0, column=1, sticky="ns")
        inner = ttk.Frame(canvas)
        win = canvas.create_window((0, 0), window=inner, anchor="nw")

        def _on_configure(_e=None):
            canvas.configure(scrollregion=canvas.bbox("all"))
            canvas.itemconfigure(win, width=canvas.winfo_width())
        inner.bind("<Configure>", _on_configure)
        canvas.bind("<Configure>", _on_configure)

        # Mouse wheel scrolling (Windows)
        def _on_mousewheel(event):
            canvas.yview_scroll(int(-1 * (event.delta / 120)), "units")
        canvas.bind_all("<MouseWheel>", _on_mousewheel)
        dlg.bind("<Destroy>", lambda e: canvas.unbind_all("<MouseWheel>") if e.widget == dlg else None)

        person_vars = {}
        account_vars = {}
        account_rows = {}

        grouped = {}
        order = []
        for sdata in scenario.account_series:
            pname = sdata.get("person", "Person")
            if pname not in grouped:
                grouped[pname] = []
                order.append(pname)
            grouped[pname].append(sdata)

        def update_person_var(pname):
            vars_for_person = [account_vars[s["key"]] for s in grouped[pname]]
            person_vars[pname].set(all(v.get() for v in vars_for_person) if vars_for_person else False)

        def toggle_person(pname):
            val = person_vars[pname].get()
            for s in grouped[pname]:
                account_vars[s["key"]].set(val)

        row = 0
        for pname in order:
            pvar = tk.BooleanVar(value=True)
            person_vars[pname] = pvar
            ttk.Checkbutton(inner, text=pname, variable=pvar, command=lambda n=pname: toggle_person(n)).grid(
                row=row, column=0, sticky="w", pady=(6, 2)
            )
            row += 1
            for sdata in grouped[pname]:
                key = sdata["key"]
                avar = tk.BooleanVar(value=True)
                account_vars[key] = avar
                account_rows[key] = sdata
                label = f"{sdata.get('account','Account')} ({sdata.get('account_type','')})"
                ttk.Checkbutton(inner, text=label, variable=avar, command=lambda n=pname: update_person_var(n)).grid(
                    row=row, column=0, sticky="w", padx=(24, 0)
                )
                row += 1

        def set_all(value):
            for v in account_vars.values():
                v.set(value)
            for pname in person_vars:
                person_vars[pname].set(value)

        btns = ttk.Frame(frm)
        btns.grid(row=3, column=0, sticky="ew", pady=(10, 0))

        def do_plot():
            selected = [account_rows[k] for k, v in account_vars.items() if v.get()]
            if not selected:
                messagebox.showinfo("No selection", "Select at least one account to plot.", parent=dlg)
                return

            # Apply chart date range from main Results tab
            try:
                start = self.chart_start_var.get().strip() or None
                end = self.chart_end_var.get().strip() or None
                start_dt = parse_date_str(start, "Chart range start") if start else scenario.start_date.strftime("%Y-%m-%d")
                end_dt = parse_date_str(end, "Chart range end") if end else scenario.end_date.strftime("%Y-%m-%d")
                if start:
                    self.chart_start_var.set(start_dt)
                if end:
                    self.chart_end_var.set(end_dt)
                start_dt_obj = datetime.strptime(start_dt, "%Y-%m-%d")
                end_dt_obj = datetime.strptime(end_dt, "%Y-%m-%d")
            except ValueError as e:
                messagebox.showerror("Invalid date range", str(e), parent=dlg)
                return

            plt.figure(figsize=(11, 6))
            plotted = 0
            for sdata in selected:
                label = f"{sdata.get('person','')} - {sdata.get('account','')} ({sdata.get('account_type','')})"
                values = sdata.get("values", [])
                n = min(len(scenario.history_dates), len(values))
                dates = []
                series_vals = []
                for d, v in zip(scenario.history_dates[:n], values[:n]):
                    if start_dt_obj <= d <= end_dt_obj:
                        dates.append(d)
                        series_vals.append(v)
                if dates:
                    plt.plot(dates, series_vals, label=label, linewidth=1.8)
                    plotted += 1

            if plotted == 0:
                messagebox.showinfo("No data", f"No account data found between {start_dt} and {end_dt}.", parent=dlg)
                plt.close()
                return

            plt.title(
                f"Account Balances Over Time (Real 2026 Dollars)\n({start_dt} to {end_dt})",
                fontsize=14,
                fontweight="bold",
            )
            plt.xlabel("Date", fontsize=12)
            plt.ylabel("Amount ($)", fontsize=12)
            plt.grid(True, linestyle=":", alpha=0.6)
            plt.legend(fontsize=9, bbox_to_anchor=(1.02, 1), loc="upper left")
            plt.tight_layout()
            plt.show()
            self.set_status(f"Plotted {plotted} account balance series.")

        ttk.Button(btns, text="Plot Selected", command=do_plot).pack(side="right")
        ttk.Button(btns, text="Close", command=dlg.destroy).pack(side="right", padx=(0, 8))


def main():
    # Use Tk themed widgets defaults
    app = FinanceSimulatorGUI()
    # Preload expenses.xlsx if it exists in cwd for convenience
    app.load_expenses_from_default_if_present()
    if app.config["expenses"]:
        app.refresh_expenses_tree()
        app.refresh_summary()
        app.refresh_result_cards()
        app.set_status(f"Loaded {len(app.config['expenses'])} expenses from {app.current_expense_path.get()}")
    app.mainloop()


if __name__ == "__main__":
    main()
