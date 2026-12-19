/* Finance Simulator - Web version
   Ported from the Python FinanceSimulator.py core logic for static GitHub Pages use.
   Default config: The Latoskis (loaded from the-latoskis.json).
*/
(function () {
  "use strict";

  // ---------- Utilities ----------
  const DAY_MS = 86400000;

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  function toNumber(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function parseDateStr(s) {
    // Expect YYYY-MM-DD
    if (!s) return null;
    if (s instanceof Date) return new Date(s.getFullYear(), s.getMonth(), s.getDate());
    const m = String(s).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function fmtDateInput(d) {
    if (!d) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function addDays(d, days) {
    const n = new Date(d.getTime());
    n.setDate(n.getDate() + days);
    return n;
  }

  function daysBetween(a, b) {
    // Whole-day difference based on local dates (config uses date-only strings).
    const da = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    const db = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((db - da) / DAY_MS);
  }

  function isSameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function fmtMoney(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "$0";
    return v.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  }

  function fmtMoney2(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "$0.00";
    return v.toLocaleString(undefined, { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function uid() { return "id_" + Math.random().toString(36).slice(2, 10); }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ---------- Default config (The Latoskis) ----------
  const DEFAULT_CONFIG = {
  "version": 2,
  "saved_at": "2026-12-19 07:15:30",
  "config": {
    "scenario": {
      "name": "The Latoskis",
      "start_date": "2026-12-16",
      "end_date": "2100-12-31"
    },
    "market": {
      "inflation_rate": 0.029,
      "hysa_rate": 0.04,
      "stock_market_rate": 0.06
    },
    "people": [
      {
        "name": "Nicole",
        "age": 26.0,
        "retirement_date": "2062-04-13",
        "filing_status": "married_filing_jointly",
        "spouse_name": "Hazen",
        "income_sources": [
          {
            "name": "Cat Mom",
            "annual_income": 100.0,
            "start_date": "2026-12-16",
            "end_date": "2100-06-01"
          }
        ],
        "accounts": [
          {
            "name": "Checking",
            "account_type": "checking",
            "balance": 100.0,
            "is_liquid": true,
            "contribution_amount": 0.0,
            "contribution_frequency_days": 14,
            "employer_match_pct": 0.0,
            "is_pre_tax": false
          }
        ]
      },
      {
        "name": "Hazen",
        "age": 26.0,
        "retirement_date": "2062-01-18",
        "income_sources": [
          {
            "name": "Self Employed Millionaire",
            "annual_income": 1000000.0,
            "start_date": "2026-12-16",
            "end_date": "2050-12-16"
          }
        ],
        "accounts": [
          {
            "name": "Checking",
            "account_type": "checking",
            "balance": 10000.0,
            "is_liquid": true,
            "contribution_amount": 0.0,
            "contribution_frequency_days": 14,
            "employer_match_pct": 0.0,
            "is_pre_tax": false
          },
          {
            "name": "401k",
            "account_type": "401k",
            "balance": 0.0,
            "is_liquid": false,
            "contribution_amount": 1000.0,
            "contribution_frequency_days": 14,
            "employer_match_pct": 0.75,
            "is_pre_tax": true
          },
          {
            "name": "Brokerage",
            "account_type": "brokerage",
            "balance": 0.0,
            "is_liquid": false,
            "contribution_amount": 1000.0,
            "contribution_frequency_days": 14,
            "employer_match_pct": 0.0,
            "is_pre_tax": false
          },
          {
            "name": "HYSA",
            "account_type": "hysa",
            "balance": 100000.0,
            "is_liquid": true,
            "contribution_amount": 0.0,
            "contribution_frequency_days": 14,
            "employer_match_pct": 0.0,
            "is_pre_tax": false
          },
          {
            "name": "HSA",
            "account_type": "hsa",
            "balance": 1000.0,
            "is_liquid": true,
            "contribution_amount": 100.0,
            "contribution_frequency_days": 14,
            "employer_match_pct": 0.0,
            "is_pre_tax": true
          }
        ],
        "filing_status": "married_filing_jointly",
        "spouse_name": "Nicole"
      }
    ],
    "expenses": [
      {
        "name": "Mortgage",
        "value": 10000.0,
        "start_date": "2026-11-14",
        "end_date": "2056-11-14",
        "frequency_days": 30,
        "adjusts_with_inflation": false,
        "is_pre_tax": false
      },
      {
        "name": "Cats",
        "value": 20000.0,
        "start_date": "2026-11-14",
        "end_date": "2100-11-14",
        "frequency_days": 30,
        "adjusts_with_inflation": true,
        "is_pre_tax": false
      },
      {
        "name": "Food",
        "value": 2000.0,
        "start_date": "2026-11-14",
        "end_date": "2100-11-14",
        "frequency_days": 30,
        "adjusts_with_inflation": true,
        "is_pre_tax": false
      }
    ],
    "tax_settings": {
      "mode": "detailed",
      "effective_tax_rate": 0.25,
      "fica_rate": 0.0765,
      "state_tax_rate": 0.05,
      "standard_deduction_single": 16100.0,
      "federal_brackets_single": [
        {
          "limit": 12400.0,
          "rate": 0.1
        },
        {
          "limit": 50400.0,
          "rate": 0.12
        },
        {
          "limit": 105700.0,
          "rate": 0.22
        },
        {
          "limit": null,
          "rate": 0.24
        }
      ]
    }
  },
  "expense_file": "expenses.xlsx"
};

  function normalizeConfig(raw) {
    const c = deepClone(raw && raw.config ? raw.config : (raw || {}));
    const scenario = c.scenario || {};
    const market = c.market || {};
    const tax = c.tax_settings || {};
    const normalized = {
      scenario: {
        name: scenario.name || "Scenario",
        start_date: scenario.start_date || "2026-01-01",
        end_date: scenario.end_date || "2050-01-01",
      },
      market: {
        inflation_rate: toNumber(market.inflation_rate, 0.03),
        hysa_rate: toNumber(market.hysa_rate, 0.04),
        stock_market_rate: toNumber(market.stock_market_rate, 0.07),
      },
      tax_settings: {
        mode: tax.mode === "effective" ? "effective" : "detailed",
        effective_tax_rate: toNumber(tax.effective_tax_rate, 0.25),
        fica_rate: toNumber(tax.fica_rate, 0.0765),
        state_tax_rate: toNumber(tax.state_tax_rate, 0.05),
        standard_deduction_single: toNumber(tax.standard_deduction_single, 16100),
        federal_brackets_single: Array.isArray(tax.federal_brackets_single) && tax.federal_brackets_single.length
          ? tax.federal_brackets_single.map(b => ({ limit: b.limit === null || b.limit === undefined ? null : toNumber(b.limit, 0), rate: toNumber(b.rate, 0) }))
          : DEFAULT_CONFIG.config.tax_settings.federal_brackets_single,
      },
      people: Array.isArray(c.people) ? c.people.map(normalizePerson) : [],
      expenses: Array.isArray(c.expenses) ? c.expenses.map(normalizeExpense) : [],
    };
    return normalized;
  }

  function normalizePerson(p) {
    return {
      name: p.name || "Person",
      age: toNumber(p.age, 30),
      retirement_date: p.retirement_date || "",
      filing_status: p.filing_status === "married_filing_jointly" ? "married_filing_jointly" : "single",
      spouse_name: p.spouse_name || "",
      income_sources: Array.isArray(p.income_sources) ? p.income_sources.map(s => ({
        name: s.name || "Income",
        annual_income: toNumber(s.annual_income, 0),
        start_date: s.start_date || "",
        end_date: s.end_date || "",
      })) : [],
      accounts: Array.isArray(p.accounts) ? p.accounts.map(a => ({
        name: a.name || "Account",
        account_type: normalizeAccountType(a.account_type),
        balance: toNumber(a.balance, 0),
        is_liquid: a.is_liquid !== false,
        contribution_amount: toNumber(a.contribution_amount, 0),
        contribution_frequency_days: Math.max(1, Math.round(toNumber(a.contribution_frequency_days, 14))),
        employer_match_pct: toNumber(a.employer_match_pct, 0),
        is_pre_tax: !!a.is_pre_tax,
      })) : [],
    };
  }

  function normalizeExpense(e) {
    return {
      name: e.name || "Expense",
      value: toNumber(e.value, 0),
      start_date: e.start_date || "",
      end_date: e.end_date || "",
      frequency_days: Math.max(1, Math.round(toNumber(e.frequency_days, 30))),
      adjusts_with_inflation: e.adjusts_with_inflation !== false,
      is_pre_tax: !!e.is_pre_tax,
    };
  }

  function normalizeAccountType(t) {
    const raw = String(t || "checking").trim().toLowerCase();
    if (raw === "hyse") return "hysa";
    const allowed = ["checking", "hysa", "hsa", "roth_ira", "401k", "brokerage"];
    return allowed.includes(raw) ? raw : "checking";
  }

  // ---------- Tax ----------
  function defaultTaxSettings() {
    return deepClone(DEFAULT_CONFIG.config.tax_settings);
  }

  function normalizeTaxSettings(settings) {
    const defaults = defaultTaxSettings();
    const src = (settings && typeof settings === "object") ? settings : {};
    let mode = String(src.mode || defaults.mode).toLowerCase();
    if (mode !== "detailed" && mode !== "effective") mode = defaults.mode;
    const out = {
      mode,
      effective_tax_rate: toNumber(src.effective_tax_rate, defaults.effective_tax_rate),
      fica_rate: toNumber(src.fica_rate, defaults.fica_rate),
      state_tax_rate: toNumber(src.state_tax_rate, defaults.state_tax_rate),
      standard_deduction_single: toNumber(src.standard_deduction_single, defaults.standard_deduction_single),
      federal_brackets_single: [],
    };
    let brackets = Array.isArray(src.federal_brackets_single) ? src.federal_brackets_single : defaults.federal_brackets_single;
    const cleaned = [];
    for (const b of brackets) {
      if (!b || typeof b !== "object") continue;
      const rate = toNumber(b.rate, NaN);
      if (!Number.isFinite(rate)) continue;
      let limit = b.limit;
      if (limit === null || limit === undefined || limit === "" || limit === "None") limit = null;
      else {
        limit = toNumber(limit, NaN);
        if (!Number.isFinite(limit) || limit <= 0) continue;
      }
      cleaned.push({ limit, rate });
    }
    if (!cleaned.length) cleaned.push(...defaults.federal_brackets_single.map(b => ({...b})));
    cleaned.sort((a,b) => (a.limit === null ? Infinity : a.limit) - (b.limit === null ? Infinity : b.limit));
    let hasOpen = false;
    for (const b of cleaned) {
      if (b.limit === null) { if (hasOpen) continue; hasOpen = true; }
      out.federal_brackets_single.push(b);
    }
    if (!hasOpen) out.federal_brackets_single[out.federal_brackets_single.length - 1].limit = null;
    return out;
  }

  function calculateAnnualTaxes(grossIncome, age, inflationFactor, filingStatus, taxSettings) {
    if (grossIncome <= 0) return 0;
    const s = normalizeTaxSettings(taxSettings);
    if (s.mode === "effective") return grossIncome * s.effective_tax_rate;
    const joint = ["married_filing_jointly","married","mfj","joint"].includes(String(filingStatus||"single").toLowerCase());
    const multiplier = joint ? 2.0 : 1.0;
    const fica = grossIncome * s.fica_rate;
    const stdDeduction = s.standard_deduction_single * multiplier * inflationFactor;
    const taxableIncome = Math.max(0, grossIncome - stdDeduction);
    let fedTax = 0;
    let prevLimit = 0;
    for (const bracket of s.federal_brackets_single) {
      const rate = toNumber(bracket.rate, 0);
      const upper = bracket.limit === null ? Infinity : (toNumber(bracket.limit, 0) * multiplier * inflationFactor);
      if (taxableIncome <= prevLimit) break;
      const taxedAmount = Math.min(taxableIncome, upper) - prevLimit;
      if (taxedAmount > 0) fedTax += taxedAmount * rate;
      prevLimit = upper;
      if (taxableIncome <= upper) break;
    }
    const stateTax = grossIncome * s.state_tax_rate;
    return fica + fedTax + stateTax;
  }

  function calculateBiweeklyWithholding(biweeklyGross, age, inflationFactor, filingStatus, taxSettings) {
    const projectedAnnualIncome = biweeklyGross * 26.0;
    const projectedAnnualTax = calculateAnnualTaxes(projectedAnnualIncome, age, inflationFactor, filingStatus, taxSettings);
    return projectedAnnualTax / 26.0;
  }

  // ---------- Model classes ----------
  class Account {
    constructor(cfg) {
      this.name = cfg.name || "Account";
      const rawType = String(cfg.account_type || "checking").toLowerCase();
      this.account_type = rawType === "hyse" ? "hysa" : rawType;
      this.balance = toNumber(cfg.balance, 0);
      this.is_liquid = cfg.is_liquid !== false;
      this.contribution_amount = toNumber(cfg.contribution_amount, 0);
      this.contribution_frequency_days = Math.max(1, Math.round(toNumber(cfg.contribution_frequency_days, 14)));
      this.employer_match_pct = this.account_type === "401k" ? toNumber(cfg.employer_match_pct, 0) : 0;
      this.is_pre_tax = !!(cfg.is_pre_tax || this.account_type === "401k" || this.account_type === "hsa");
      if (cfg.contribution_basis === undefined || cfg.contribution_basis === null) {
        this.contribution_basis = this.account_type === "roth_ira" ? Math.max(0, this.balance) : 0;
      } else {
        this.contribution_basis = Math.max(0, Math.min(toNumber(cfg.contribution_basis, 0), this.balance));
      }
    }

    deposit(amount) {
      if (amount > 0) {
        this.balance += amount;
        if (this.account_type === "roth_ira") this.contribution_basis += amount;
      }
    }

    withdraw(amount, currentAge) {
      if (amount <= 0) return 0;
      if (this.account_type === "roth_ira") {
        const basis = Math.min(this.balance, Math.max(0, toNumber(this.contribution_basis, 0)));
        const earnings = Math.max(0, this.balance - basis);
        const takeBasis = Math.min(amount, basis);
        let remaining = amount - takeBasis;
        if (remaining <= 0) {
          this.balance -= takeBasis;
          this.contribution_basis = basis - takeBasis;
          return 0;
        }
        const penaltyApplies = (!this.is_liquid) && currentAge < 59.5;
        const earningsMultiplier = penaltyApplies ? 1.10 : 1.0;
        const effectiveEarningsNeeded = remaining * earningsMultiplier;
        if (earnings >= effectiveEarningsNeeded) {
          this.balance -= (takeBasis + effectiveEarningsNeeded);
          this.contribution_basis = basis - takeBasis;
          return 0;
        }
        const coveredEarningsAmount = earnings / earningsMultiplier;
        const coveredTotal = takeBasis + coveredEarningsAmount;
        this.balance = 0;
        this.contribution_basis = 0;
        return Math.max(0, amount - coveredTotal);
      }

      let effectiveAmount = amount;
      if (!this.is_liquid && this.account_type === "401k" && currentAge < 59.5) effectiveAmount *= 1.10;
      else if (!this.is_liquid && this.account_type === "hsa" && currentAge < 65) effectiveAmount *= 1.20;

      if (this.balance >= effectiveAmount) {
        this.balance -= effectiveAmount;
        return 0;
      }
      const shortfall = effectiveAmount - this.balance;
      this.balance = 0;
      return shortfall;
    }
  }

  class IncomeSource {
    constructor(cfg) {
      this.name = cfg.name || "Income";
      this.annual_income = toNumber(cfg.annual_income, 0);
      this.start_date = parseDateStr(cfg.start_date);
      this.end_date = parseDateStr(cfg.end_date);
    }
    isActive(currentDate) {
      if (this.start_date && currentDate < this.start_date) return false;
      if (this.end_date && currentDate > this.end_date) return false;
      return true;
    }
  }

  class Person {
    constructor(cfg) {
      this.name = cfg.name || "Person";
      this.age = toNumber(cfg.age, 30);
      this.retirement_date = parseDateStr(cfg.retirement_date);
      const status = String(cfg.filing_status || "single").toLowerCase();
      this.filing_status = (["married_filing_jointly","married","mfj","joint"].includes(status)) ? "married_filing_jointly" : "single";
      this.spouse_name = (cfg.spouse_name || "").trim() || null;
      this.income_sources = (cfg.income_sources || []).map(s => new IncomeSource(s));
      this.accounts = (cfg.accounts || []).map(a => new Account(a));
      this.ytd_gross_income = 0;
      this.ytd_taxes_withheld = 0;
    }
    get isMarriedFilingJointly() { return this.filing_status === "married_filing_jointly"; }
    isRetired(currentDate) { return this.retirement_date !== null && currentDate >= this.retirement_date; }
    getTotalActiveBiweeklyGross(currentDate, inflationFactor) {
      if (this.isRetired(currentDate)) return 0;
      let total = 0;
      for (const src of this.income_sources) {
        if (src.isActive(currentDate)) total += (src.annual_income * inflationFactor) / 26.0;
      }
      return total;
    }
    getTotalNetWorth() { return this.accounts.reduce((s,a) => s + a.balance, 0); }
    getCheckingAccount() {
      return this.accounts.find(a => a.account_type === "checking") || this.accounts[0] || null;
    }
    payAmount(amount) {
      let remaining = amount;
      const priority = { checking:0, hyse:1, hysa:1, hsa:1, brokerage:2, roth_ira:3, roth:3, "401k":4 };
      const ordered = this.accounts.map((a,i) => ({a,i})).sort((x,y) => {
        const px = priority[x.a.account_type] ?? 99;
        const py = priority[y.a.account_type] ?? 99;
        return px !== py ? px - py : x.i - y.i;
      });
      for (const {a} of ordered) {
        if (remaining <= 0) break;
        if (a.balance > 0) remaining = a.withdraw(remaining, this.age);
      }
      return remaining;
    }
  }

  class Household {
    constructor(name, people) {
      this.name = name || "Household";
      this.people = people || [];
    }
    getTotalNetWorth() { return this.people.reduce((s,p) => s + p.getTotalNetWorth(), 0); }
    getTotalLiquidNetWorth() {
      return this.people.reduce((s,p) => s + p.accounts.reduce((x,a) => x + (a.is_liquid ? a.balance : 0), 0), 0);
    }
    processExpense(totalExpense) {
      if (!this.people.length) return 0;
      const splitAmount = totalExpense / this.people.length;
      let totalPaid = 0;
      const warnings = [];
      for (const person of this.people) {
        const shortfall = person.payAmount(splitAmount);
        const paidByPerson = splitAmount - shortfall;
        totalPaid += paidByPerson;
        if (shortfall > 0) {
          let uncovered = shortfall;
          for (const other of this.people) {
            if (other !== person && uncovered > 0) {
              const otherShortfall = other.payAmount(uncovered);
              totalPaid += (uncovered - otherShortfall);
              uncovered = otherShortfall;
            }
          }
          if (uncovered > 0) warnings.push(`Uncovered shortfall: ${fmtMoney2(uncovered)}`);
        }
      }
      return { paid: totalPaid, warnings };
    }
  }

  function expenseNominalValue(exp, inflationFactor) {
    const base = toNumber(exp.value, 0);
    return exp.adjusts_with_inflation ? base * inflationFactor : base;
  }

  function isExpenseDue(exp, currentDate) {
    const start = parseDateStr(exp.start_date);
    const end = parseDateStr(exp.end_date);
    if (!start || currentDate < start) return false;
    if (end && currentDate > end) return false;
    const daysSinceStart = daysBetween(start, currentDate);
    const freq = Math.max(1, Math.round(toNumber(exp.frequency_days, 30)));
    return daysSinceStart >= 0 && (daysSinceStart % freq === 0);
  }

  function runScenario(config) {
    const cfg = normalizeConfig(config);
    const startDate = parseDateStr(cfg.scenario.start_date);
    const endDate = parseDateStr(cfg.scenario.end_date);
    if (!startDate || !endDate) throw new Error("Start and end dates are required (YYYY-MM-DD).");
    if (endDate < startDate) throw new Error("End date must be on or after start date.");
    if (!cfg.people.length) throw new Error("Add at least one person to run the simulation.");

    const market = cfg.market;
    const taxSettings = normalizeTaxSettings(cfg.tax_settings);
    const people = cfg.people.map(p => new Person(p));
    const household = new Household(cfg.scenario.name || "Household", people);
    const expenses = cfg.expenses.map(normalizeExpense);

    // Tax groups (MFJ pairs share a return)
    const peopleByName = new Map(people.map(p => [p.name, p]));
    const taxGroups = [];
    const claimed = new Set();
    for (const person of people) {
      if (claimed.has(person)) continue;
      const group = [person];
      if (person.isMarriedFilingJointly && person.spouse_name) {
        const spouse = peopleByName.get(person.spouse_name);
        if (spouse && spouse !== person && spouse.isMarriedFilingJointly && spouse.spouse_name === person.name && !claimed.has(spouse)) {
          group.push(spouse);
          claimed.add(spouse);
        }
      }
      claimed.add(person);
      taxGroups.push(group);
    }
    const groupStatus = (group) => group.length > 1 ? "married_filing_jointly" : "single";
    const taxGroupOf = new Map();
    for (const g of taxGroups) for (const m of g) taxGroupOf.set(m, g);

    // Simulation state
    let currentDate = new Date(startDate.getTime());
    let pendingPreTaxExpenses = 0;
    const warnings = [];
    let warningCount = 0;
    function warn(msg) { warningCount++; if (warnings.length < 12) warnings.push(msg); }

    const historyDates = [];
    const historyLiquid = [];
    const historyTotal = [];
    let totalIncomeReal = 0; // net deposits (post-tax cash that hit checking), real
    let totalExpensesReal = 0; // paid expenses, real
    let totalTaxesReal = 0;

    // Inflation indexing
    const baseInflation = toNumber(market.inflation_rate, 0);
    let inflationIndex = 1.0;
    const daysFromBaseToStart = daysBetween(new Date(2026,0,1), startDate);
    let realDeflatorIndex = Math.pow(1 + baseInflation, daysFromBaseToStart / 365.25);

    function recordHistory(date) {
      const deflator = realDeflatorIndex > 0 ? realDeflatorIndex : 1;
      historyDates.push(fmtDateInput(date));
      historyLiquid.push(household.getTotalLiquidNetWorth() / deflator);
      historyTotal.push(household.getTotalNetWorth() / deflator);
    }

    // Record initial point
    recordHistory(currentDate);

    const maxDays = 40000; // safety guard
    let dayCount = 0;

    while (currentDate <= endDate) {
      if (++dayCount > maxDays) { warn("Simulation stopped: exceeded maximum day count."); break; }
      const daysSinceSimStart = daysBetween(startDate, currentDate);
      const inflationFactor = inflationIndex;
      const inflationRate = toNumber(market.inflation_rate, 0);
      const hysaRate = toNumber(market.hysa_rate, 0);
      const stockRate = toNumber(market.stock_market_rate, 0);

      const dailyHysaMultiplier = Math.pow(1 + hysaRate, 1 / 365.25);
      const dailyStockMultiplier = Math.pow(1 + stockRate, 1 / 365.25);
      const dailyInflationMultiplier = Math.pow(1 + inflationRate, 1 / 365.25);

      // 1. Age + growth
      for (const person of people) {
        person.age += 1 / 365.25;
        for (const acc of person.accounts) {
          if (acc.account_type === "hyse" || acc.account_type === "hysa") {
            acc.balance *= dailyHysaMultiplier;
          } else if (["401k","roth_ira","brokerage","hsa"].includes(acc.account_type)) {
            acc.balance *= dailyStockMultiplier;
          }
        }
      }

      // Queue pre-tax expenses due today
      for (const exp of expenses) {
        if (!exp.is_pre_tax) continue;
        if (isExpenseDue(exp, currentDate)) {
          pendingPreTaxExpenses += expenseNominalValue(exp, inflationFactor);
        }
      }

      const isPayday = (daysSinceSimStart % 14 === 0);
      const paydayPlan = new Map(); // person -> plan

      if (isPayday) {
        // Withhold pre-tax account contributions from gross
        for (const person of people) {
          const gross = person.getTotalActiveBiweeklyGross(currentDate, inflationFactor);
          if (gross <= 0) continue;
          const deductions = [];
          let remaining = gross;
          for (const acc of person.accounts) {
            if (remaining <= 0) break;
            if (acc.account_type === "checking" || acc.contribution_amount <= 0) continue;
            if (!acc.is_pre_tax) continue;
            if (acc.contribution_frequency_days <= 0) continue;
            if (daysSinceSimStart % acc.contribution_frequency_days !== 0) continue;
            const nominalContrib = acc.contribution_amount * inflationFactor;
            const actualDeduction = Math.min(remaining, nominalContrib);
            if (actualDeduction <= 0) continue;
            acc.deposit(actualDeduction);
            if (acc.account_type === "401k" && acc.employer_match_pct > 0) {
              acc.deposit(actualDeduction * acc.employer_match_pct);
            }
            deductions.push({ amount: actualDeduction });
            remaining -= actualDeduction;
          }
          paydayPlan.set(person, { gross, accountDeductions: deductions, remaining, expenseDeduction: 0 });
        }

        // Split queued pre-tax expenses across available payroll capacity
        let totalCapacity = 0;
        for (const plan of paydayPlan.values()) totalCapacity += plan.remaining;
        const expenseWithheld = Math.min(pendingPreTaxExpenses, totalCapacity);
        if (totalCapacity > 0) {
          for (const plan of paydayPlan.values()) {
            plan.expenseDeduction = expenseWithheld * (plan.remaining / totalCapacity);
          }
        }
        pendingPreTaxExpenses -= expenseWithheld;
      }

      // Compute withholding per tax return (joint combines taxable wages)
      const withholdingByPerson = new Map();
      for (const group of taxGroups) {
        const members = group.filter(p => paydayPlan.has(p));
        if (!members.length) continue;
        const taxableByPerson = new Map();
        let groupTaxable = 0;
        for (const member of members) {
          const plan = paydayPlan.get(member);
          const preTax = plan.accountDeductions.reduce((s,d) => s + d.amount, 0) + plan.expenseDeduction;
          const taxable = Math.max(0, plan.gross - preTax);
          taxableByPerson.set(member, taxable);
          groupTaxable += taxable;
        }
        const groupWithheld = calculateBiweeklyWithholding(groupTaxable, group[0].age, inflationFactor, groupStatus(group), taxSettings);
        for (const member of members) {
          const share = groupTaxable > 0 ? (taxableByPerson.get(member) / groupTaxable) : (1 / members.length);
          withholdingByPerson.set(member, groupWithheld * share);
        }
      }

      // 2. Deposit net pay and do post-tax contributions
      for (const person of people) {
        const checking = person.getCheckingAccount();
        if (isPayday && paydayPlan.has(person)) {
          const plan = paydayPlan.get(person);
          const totalPreTax = plan.accountDeductions.reduce((s,d) => s + d.amount, 0) + plan.expenseDeduction;
          const taxableGross = Math.max(0, plan.gross - totalPreTax);
          let withheld = withholdingByPerson.has(person) ? withholdingByPerson.get(person) : calculateBiweeklyWithholding(taxableGross, person.age, inflationFactor, person.filing_status, taxSettings);
          withheld = Math.max(0, withheld);
          const netPay = Math.max(0, taxableGross - withheld);
          person.ytd_gross_income += taxableGross;
          person.ytd_taxes_withheld += withheld;
          if (checking) checking.deposit(netPay);

          const deflatorNow = realDeflatorIndex > 0 ? realDeflatorIndex : 1;
          totalIncomeReal += netPay / deflatorNow;
          totalTaxesReal += withheld / deflatorNow;
        }

        // Post-tax automated contributions from checking (only while earning active income)
        if (person.getTotalActiveBiweeklyGross(currentDate, inflationFactor) > 0 && checking) {
          for (const acc of person.accounts) {
            if (acc.account_type === "checking" || acc.contribution_amount <= 0) continue;
            if (acc.is_pre_tax) continue;
            if (acc.contribution_frequency_days > 0 && (daysSinceSimStart % acc.contribution_frequency_days === 0)) {
              const nominalContrib = acc.contribution_amount * inflationFactor;
              const actualTransfer = Math.min(checking.balance, nominalContrib);
              if (actualTransfer > 0) {
                checking.balance -= actualTransfer;
                acc.deposit(actualTransfer);
              }
            }
          }
        }
      }

      // D. End-of-Year Tax Reconciliation (Dec 31)
      if (currentDate.getMonth() === 11 && currentDate.getDate() === 31) {
        for (const group of taxGroups) {
          const groupGross = group.reduce((s,p) => s + p.ytd_gross_income, 0);
          const groupWithheld = group.reduce((s,p) => s + p.ytd_taxes_withheld, 0);
          if (groupGross > 0 || groupWithheld > 0) {
            const actualAnnualTax = calculateAnnualTaxes(groupGross, group[0].age, inflationFactor, groupStatus(group), taxSettings);
            const taxDifference = groupWithheld - actualAnnualTax; // + refund, - owed
            for (const person of group) {
              const share = groupGross > 0 ? (person.ytd_gross_income / groupGross) : (1 / group.length);
              const personDifference = taxDifference * share;
              const checking = person.getCheckingAccount();
              if (personDifference > 0 && checking) {
                checking.deposit(personDifference);
                const deflatorNow = realDeflatorIndex > 0 ? realDeflatorIndex : 1;
                totalIncomeReal += personDifference / deflatorNow; // refund back to cash
                totalTaxesReal -= personDifference / deflatorNow;
              } else if (personDifference < 0) {
                const amountOwed = Math.abs(personDifference);
                const unpaid = person.payAmount(amountOwed);
                const deflatorNow = realDeflatorIndex > 0 ? realDeflatorIndex : 1;
                totalTaxesReal += (amountOwed - unpaid) / deflatorNow;
                if (unpaid > 0) warn(`${fmtDateInput(currentDate)}: ${person.name} could not fully pay tax bill (${fmtMoney2(amountOwed)} owed, ${fmtMoney2(unpaid)} unpaid).`);
              }
            }
          }
          for (const person of group) {
            person.ytd_gross_income = 0;
            person.ytd_taxes_withheld = 0;
          }
        }
      }

      // 3. Process post-tax expenses
      for (const exp of expenses) {
        if (exp.is_pre_tax) continue;
        if (isExpenseDue(exp, currentDate)) {
          const nominal = expenseNominalValue(exp, inflationFactor);
          const res = household.processExpense(nominal);
          const deflatorNow = realDeflatorIndex > 0 ? realDeflatorIndex : 1;
          totalExpensesReal += res.paid / deflatorNow;
          for (const w of res.warnings) warn(`${fmtDateInput(currentDate)} (${exp.name}): ${w}`);
        }
      }

      // 4. Record history monthly (1st of month) + start/end to keep chart light
      const nextDate = addDays(currentDate, 1);
      const isMonthBoundary = (nextDate.getDate() === 1);
      const isEnd = isSameDay(currentDate, endDate);
      if (isMonthBoundary || isEnd) {
        recordHistory(currentDate);
      }

      // Advance
      currentDate = nextDate;
      inflationIndex *= dailyInflationMultiplier;
      realDeflatorIndex *= dailyInflationMultiplier;
    }

    // Ensure final point exists
    if (!historyDates.length || historyDates[historyDates.length - 1] !== fmtDateInput(endDate)) {
      // use last known realDeflatorIndex state (already advanced past end); recompute deflator at end
      const daysFromBaseToEnd = daysBetween(new Date(2026,0,1), endDate);
      const deflatorEnd = Math.pow(1 + baseInflation, daysFromBaseToEnd / 365.25);
      historyDates.push(fmtDateInput(endDate));
      historyLiquid.push(household.getTotalLiquidNetWorth() / deflatorEnd);
      historyTotal.push(household.getTotalNetWorth() / deflatorEnd);
    }

    if (warningCount > warnings.length) {
      warnings.push(`...and ${warningCount - warnings.length} more warning(s).`);
    }

    // Final balances
    const finalBalances = [];
    for (const p of people) {
      for (const a of p.accounts) {
        const deflatorEnd = Math.pow(1 + baseInflation, daysBetween(new Date(2026,0,1), endDate) / 365.25);
        finalBalances.push({
          person: p.name,
          account: a.name,
          type: a.account_type,
          balanceReal: a.balance / deflatorEnd,
          balanceNominal: a.balance,
        });
      }
    }

    const deflatorEnd = Math.pow(1 + baseInflation, daysBetween(new Date(2026,0,1), endDate) / 365.25);
    return {
      config: cfg,
      historyDates,
      historyLiquid,
      historyTotal,
      totalIncomeReal,
      totalExpensesReal,
      totalTaxesReal,
      finalTotalReal: household.getTotalNetWorth() / deflatorEnd,
      finalLiquidReal: household.getTotalLiquidNetWorth() / deflatorEnd,
      finalBalances,
      warnings,
    };
  }

  // ---------- Charting (simple canvas, no dependencies) ----------
  function drawLineChart(canvas, labels, series, opts) {
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 600;
    const cssH = canvas.clientHeight || 320;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const pad = { top: 18, right: 18, bottom: 34, left: 64 };
    const w = cssW - pad.left - pad.right;
    const h = cssH - pad.top - pad.bottom;
    if (w <= 20 || h <= 20 || !labels.length) return;

    const allValues = series.flatMap(s => s.data).filter(v => Number.isFinite(v));
    let minY = Math.min(0, ...allValues);
    let maxY = Math.max(1, ...allValues);
    if (minY === maxY) { maxY = minY + 1; }
    // nice padding
    const range = maxY - minY;
    maxY += range * 0.08;
    minY -= range * 0.04;
    if (minY > 0) minY = 0;

    function xFor(i) {
      if (labels.length === 1) return pad.left + w / 2;
      return pad.left + (i / (labels.length - 1)) * w;
    }
    function yFor(v) {
      const t = (v - minY) / (maxY - minY);
      return pad.top + h - t * h;
    }

    // grid + y labels
    ctx.font = "12px Segoe UI, Arial, sans-serif";
    ctx.fillStyle = "#5b6776";
    ctx.strokeStyle = "#dbe4ee";
    ctx.lineWidth = 1;
    const ticks = 5;
    for (let i = 0; i <= ticks; i++) {
      const v = minY + (i / ticks) * (maxY - minY);
      const y = yFor(v);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + w, y);
      ctx.stroke();
      ctx.fillStyle = "#5b6776";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(compactMoney(v), pad.left - 8, y);
    }

    // x labels (up to 6)
    const xTickCount = Math.min(6, labels.length);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i < xTickCount; i++) {
      const idx = Math.round((i / Math.max(1, xTickCount - 1)) * (labels.length - 1));
      const x = xFor(idx);
      ctx.fillStyle = "#5b6776";
      ctx.fillText(shortDate(labels[idx]), x, pad.top + h + 8);
    }

    // lines
    for (const s of series) {
      ctx.beginPath();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width || 2.2;
      if (s.dash) ctx.setLineDash(s.dash); else ctx.setLineDash([]);
      s.data.forEach((v, i) => {
        const x = xFor(i);
        const y = yFor(v);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // legend
    let lx = pad.left;
    const ly = 6;
    ctx.font = "12px Segoe UI, Arial, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const s of series) {
      ctx.fillStyle = s.color;
      ctx.fillRect(lx, ly - 4, 14, 3);
      ctx.fillStyle = "#33424f";
      ctx.fillText(s.label, lx + 18, ly);
      lx += 18 + ctx.measureText(s.label).width + 18;
      if (lx > cssW - 100) { lx = pad.left; } // simple wrap guard
    }
  }

  function drawBarChart(canvas, items, opts) {
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 600;
    const cssH = canvas.clientHeight || 300;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const pad = { top: 20, right: 18, bottom: 40, left: 64 };
    const w = cssW - pad.left - pad.right;
    const h = cssH - pad.top - pad.bottom;
    if (w <= 20 || h <= 20) return;
    const values = items.map(it => it.value);
    const maxY = Math.max(1, ...values) * 1.15;
    const minY = 0;
    function yFor(v) {
      const t = (v - minY) / (maxY - minY);
      return pad.top + h - t * h;
    }

    // grid
    ctx.font = "12px Segoe UI, Arial, sans-serif";
    ctx.strokeStyle = "#dbe4ee";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const v = minY + (i / 4) * (maxY - minY);
      const y = yFor(v);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + w, y);
      ctx.stroke();
      ctx.fillStyle = "#5b6776";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(compactMoney(v), pad.left - 8, y);
    }

    const slot = w / items.length;
    const barW = Math.min(120, slot * 0.5);
    items.forEach((it, i) => {
      const x = pad.left + i * slot + (slot - barW) / 2;
      const y = yFor(it.value);
      const bh = (pad.top + h) - y;
      ctx.fillStyle = it.color;
      ctx.fillRect(x, y, barW, bh);
      ctx.fillStyle = "#33424f";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(it.label, pad.left + i * slot + slot / 2, pad.top + h + 8);
      ctx.textBaseline = "bottom";
      ctx.fillStyle = "#1f2a37";
      ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
      ctx.fillText(fmtMoney(it.value), pad.left + i * slot + slot / 2, y - 4);
      ctx.font = "12px Segoe UI, Arial, sans-serif";
    });
  }

  function compactMoney(v) {
    const abs = Math.abs(v);
    const sign = v < 0 ? "-" : "";
    if (abs >= 1_000_000_000) return sign + "$" + (abs/1_000_000_000).toFixed(1) + "B";
    if (abs >= 1_000_000) return sign + "$" + (abs/1_000_000).toFixed(1) + "M";
    if (abs >= 1_000) return sign + "$" + (abs/1_000).toFixed(0) + "k";
    return sign + "$" + Math.round(abs);
  }
  function shortDate(iso) {
    const d = parseDateStr(iso);
    if (!d) return iso;
    return d.getFullYear().toString();
  }

  // ---------- UI / App ----------
  let state = {
    config: normalizeConfig(DEFAULT_CONFIG),
    lastResult: null,
  };

  function $(id) { return document.getElementById(id); }

  function setStatus(msg, kind) {
    const el = $("sim-status");
    if (!el) return;
    el.textContent = msg;
    el.className = "sim-status" + (kind === "error" ? " is-error" : kind === "ok" ? " is-ok" : "");
  }

  function loadDefaultConfig() {
    state.config = normalizeConfig(DEFAULT_CONFIG);
    renderAll();
    setStatus('Loaded "The Latoskis" example configuration.', "ok");
  }

  function renderAll() {
    const c = state.config;
    $("scenario-name").value = c.scenario.name || "";
    $("start-date").value = c.scenario.start_date || "";
    $("end-date").value = c.scenario.end_date || "";
    $("inflation-rate").value = (toNumber(c.market.inflation_rate, 0) * 100).toFixed(2).replace(/\.00$/,"");
    $("hysa-rate").value = (toNumber(c.market.hysa_rate, 0) * 100).toFixed(2).replace(/\.00$/,"");
    $("stock-rate").value = (toNumber(c.market.stock_market_rate, 0) * 100).toFixed(2).replace(/\.00$/,"");
    renderPeople();
    renderExpenses();
  }

  function readConfigFromForm() {
    // Start from current state (which has ids/structure) then overlay scalar fields
    const c = deepClone(state.config);
    c.scenario.name = $("scenario-name").value.trim() || "Scenario";
    c.scenario.start_date = $("start-date").value;
    c.scenario.end_date = $("end-date").value;
    c.market.inflation_rate = toNumber($("inflation-rate").value, 0) / 100;
    c.market.hysa_rate = toNumber($("hysa-rate").value, 0) / 100;
    c.market.stock_market_rate = toNumber($("stock-rate").value, 0) / 100;
    // People and expenses are kept in sync via input events; normalize on read
    return normalizeConfig(c);
  }

  function syncScenarioMarketFromInputs() {
    const c = state.config;
    c.scenario.name = $("scenario-name").value.trim() || "Scenario";
    c.scenario.start_date = $("start-date").value;
    c.scenario.end_date = $("end-date").value;
    c.market.inflation_rate = toNumber($("inflation-rate").value, 0) / 100;
    c.market.hysa_rate = toNumber($("hysa-rate").value, 0) / 100;
    c.market.stock_market_rate = toNumber($("stock-rate").value, 0) / 100;
  }

  // ---------- Render People ----------
  function renderPeople() {
    const wrap = $("people-list");
    const people = state.config.people;
    if (!people.length) {
      wrap.innerHTML = '<p class="empty-row" style="padding:12px 0;color:var(--ink-soft);font-style:italic;">No people yet. Add a person to get started.</p>';
      return;
    }
    wrap.innerHTML = people.map((p, pIdx) => personBlockHtml(p, pIdx)).join("");
  }

  function personBlockHtml(p, pIdx) {
    const incomeRows = (p.income_sources || []).map((inc, iIdx) => `
      <div class="sub-row income-row">
        <label class="field">
          <span class="field-label">Name</span>
          <input class="field-input" data-action="income-field" data-p="${pIdx}" data-i="${iIdx}" data-field="name" value="${escapeHtml(inc.name)}">
        </label>
        <label class="field">
          <span class="field-label">Annual income ($)</span>
          <input class="field-input" type="number" min="0" step="100" data-action="income-field" data-p="${pIdx}" data-i="${iIdx}" data-field="annual_income" value="${escapeHtml(inc.annual_income)}">
        </label>
        <label class="field">
          <span class="field-label">Start</span>
          <input class="field-input" type="date" data-action="income-field" data-p="${pIdx}" data-i="${iIdx}" data-field="start_date" value="${escapeHtml(inc.start_date || "")}">
        </label>
        <label class="field">
          <span class="field-label">End</span>
          <input class="field-input" type="date" data-action="income-field" data-p="${pIdx}" data-i="${iIdx}" data-field="end_date" value="${escapeHtml(inc.end_date || "")}">
        </label>
        <div class="row-remove">
          <button type="button" class="mini-btn danger" data-action="remove-income" data-p="${pIdx}" data-i="${iIdx}">Remove</button>
        </div>
      </div>`).join("");

    const accountRows = (p.accounts || []).map((a, aIdx) => `
      <div class="sub-row account-row">
        <label class="field">
          <span class="field-label">Name</span>
          <input class="field-input" data-action="account-field" data-p="${pIdx}" data-a="${aIdx}" data-field="name" value="${escapeHtml(a.name)}">
        </label>
        <label class="field">
          <span class="field-label">Type</span>
          <select class="field-input" data-action="account-field" data-p="${pIdx}" data-a="${aIdx}" data-field="account_type">
            ${accountTypeOptions(a.account_type)}
          </select>
        </label>
        <label class="field">
          <span class="field-label">Balance ($)</span>
          <input class="field-input" type="number" step="100" data-action="account-field" data-p="${pIdx}" data-a="${aIdx}" data-field="balance" value="${escapeHtml(a.balance)}">
        </label>
        <label class="field">
          <span class="field-label">Contribution ($)</span>
          <input class="field-input" type="number" step="50" min="0" data-action="account-field" data-p="${pIdx}" data-a="${aIdx}" data-field="contribution_amount" value="${escapeHtml(a.contribution_amount)}">
        </label>
        <label class="field">
          <span class="field-label">Every (days)</span>
          <input class="field-input" type="number" step="1" min="1" data-action="account-field" data-p="${pIdx}" data-a="${aIdx}" data-field="contribution_frequency_days" value="${escapeHtml(a.contribution_frequency_days)}">
        </label>
        <div class="row-remove">
          <button type="button" class="mini-btn danger" data-action="remove-account" data-p="${pIdx}" data-a="${aIdx}">Remove</button>
        </div>
      </div>`).join("");

    return `
      <div class="person-block" data-person="${pIdx}">
        <div class="person-block-header">
          <div>
            <p class="person-block-title">${escapeHtml(p.name || "Person")}</p>
            <p class="person-block-meta">${(p.income_sources||[]).length} income source(s) &middot; ${(p.accounts||[]).length} account(s)</p>
          </div>
          <button type="button" class="mini-btn danger" data-action="remove-person" data-p="${pIdx}">Remove person</button>
        </div>

        <div class="person-grid">
          <label class="field">
            <span class="field-label">Name</span>
            <input class="field-input" data-action="person-field" data-p="${pIdx}" data-field="name" value="${escapeHtml(p.name)}">
          </label>
          <label class="field">
            <span class="field-label">Age</span>
            <input class="field-input" type="number" min="0" step="1" data-action="person-field" data-p="${pIdx}" data-field="age" value="${escapeHtml(p.age)}">
          </label>
          <label class="field">
            <span class="field-label">Retirement date</span>
            <input class="field-input" type="date" data-action="person-field" data-p="${pIdx}" data-field="retirement_date" value="${escapeHtml(p.retirement_date || "")}">
          </label>
        </div>

        <div class="person-subsection">
          <div class="subsection-header">
            <h3>Income sources</h3>
            <button type="button" class="mini-btn" data-action="add-income" data-p="${pIdx}">+ Add income</button>
          </div>
          <div class="sub-list">
            ${incomeRows || '<p class="field-hint" style="margin:4px 0;">No income sources.</p>'}
          </div>
        </div>

        <div class="person-subsection">
          <div class="subsection-header">
            <h3>Accounts</h3>
            <button type="button" class="mini-btn" data-action="add-account" data-p="${pIdx}">+ Add account</button>
          </div>
          <div class="sub-list">
            ${accountRows || '<p class="field-hint" style="margin:4px 0;">No accounts.</p>'}
          </div>
        </div>
      </div>`;
  }

  function accountTypeOptions(selected) {
    const opts = [
      ["checking", "Checking"],
      ["hysa", "HYSA / Savings"],
      ["hsa", "HSA"],
      ["401k", "401(k)"],
      ["roth_ira", "Roth IRA"],
      ["brokerage", "Brokerage"],
    ];
    return opts.map(([v, label]) => `<option value="${v}" ${selected === v ? "selected" : ""}>${label}</option>`).join("");
  }

  // ---------- Render Expenses ----------
  function renderExpenses() {
    const tbody = $("expenses-tbody");
    const expenses = state.config.expenses;
    if (!expenses.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-row">No expenses yet.</td></tr>';
      return;
    }
    tbody.innerHTML = expenses.map((e, idx) => `
      <tr>
        <td><input class="table-input" data-action="expense-field" data-e="${idx}" data-field="name" value="${escapeHtml(e.name)}"></td>
        <td><input class="table-input num" type="number" min="0" step="50" data-action="expense-field" data-e="${idx}" data-field="value" value="${escapeHtml(e.value)}"></td>
        <td><input class="table-input num" type="number" min="1" step="1" data-action="expense-field" data-e="${idx}" data-field="frequency_days" value="${escapeHtml(e.frequency_days)}"></td>
        <td><input class="table-input" type="date" data-action="expense-field" data-e="${idx}" data-field="start_date" value="${escapeHtml(e.start_date || "")}"></td>
        <td><input class="table-input" type="date" data-action="expense-field" data-e="${idx}" data-field="end_date" value="${escapeHtml(e.end_date || "")}"></td>
        <td style="text-align:center;"><input class="table-check" type="checkbox" data-action="expense-check" data-e="${idx}" data-field="adjusts_with_inflation" ${e.adjusts_with_inflation ? "checked" : ""}></td>
        <td style="text-align:center;"><input class="table-check" type="checkbox" data-action="expense-check" data-e="${idx}" data-field="is_pre_tax" ${e.is_pre_tax ? "checked" : ""}></td>
        <td><button type="button" class="mini-btn danger" data-action="remove-expense" data-e="${idx}">Remove</button></td>
      </tr>`).join("");
  }

  // ---------- Events ----------
  function bindEvents() {
    $("run-sim-btn").addEventListener("click", onRun);
    $("reset-default-btn").addEventListener("click", () => {
      loadDefaultConfig();
      clearResults();
    });
    $("download-config-btn").addEventListener("click", onDownloadConfig);
    $("load-config-input").addEventListener("change", onLoadConfigFile);
    $("add-person-btn").addEventListener("click", () => {
      syncScenarioMarketFromInputs();
      state.config.people.push({
        name: "New Person",
        age: 30,
        retirement_date: "",
        filing_status: "single",
        spouse_name: "",
        income_sources: [{ name: "Salary", annual_income: 60000, start_date: state.config.scenario.start_date || "", end_date: "" }],
        accounts: [{ name: "Checking", account_type: "checking", balance: 0, is_liquid: true, contribution_amount: 0, contribution_frequency_days: 14, employer_match_pct: 0, is_pre_tax: false }]
      });
      renderPeople();
    });
    $("add-expense-btn").addEventListener("click", () => {
      syncScenarioMarketFromInputs();
      state.config.expenses.push({
        name: "New expense",
        value: 100,
        start_date: state.config.scenario.start_date || "",
        end_date: "",
        frequency_days: 30,
        adjusts_with_inflation: true,
        is_pre_tax: false,
      });
      renderExpenses();
    });

    // Delegation for dynamic person/account/income controls
    $("people-list").addEventListener("input", onPeopleInput);
    $("people-list").addEventListener("change", onPeopleInput);
    $("people-list").addEventListener("click", onPeopleClick);
    $("expenses-tbody").addEventListener("input", onExpenseInput);
    $("expenses-tbody").addEventListener("change", onExpenseInput);
    $("expenses-tbody").addEventListener("click", onExpenseClick);

    // Keep scenario/market in sync
    ["scenario-name","start-date","end-date","inflation-rate","hysa-rate","stock-rate"].forEach(id => {
      $(id).addEventListener("input", syncScenarioMarketFromInputs);
      $(id).addEventListener("change", syncScenarioMarketFromInputs);
    });

    window.addEventListener("resize", () => {
      if (state.lastResult) renderCharts(state.lastResult);
    });
  }

  function onPeopleInput(e) {
    const t = e.target;
    const action = t.getAttribute("data-action");
    if (action === "person-field") {
      const p = state.config.people[Number(t.getAttribute("data-p"))];
      if (!p) return;
      const field = t.getAttribute("data-field");
      p[field] = (field === "age") ? toNumber(t.value, p.age) : t.value;
      // Update header name live
      if (field === "name") {
        const block = t.closest(".person-block");
        if (block) {
          const title = block.querySelector(".person-block-title");
          if (title) title.textContent = p.name || "Person";
        }
      }
    } else if (action === "income-field") {
      const p = state.config.people[Number(t.getAttribute("data-p"))];
      const inc = p && p.income_sources[Number(t.getAttribute("data-i"))];
      if (!inc) return;
      const field = t.getAttribute("data-field");
      inc[field] = (field === "annual_income") ? toNumber(t.value, 0) : t.value;
    } else if (action === "account-field") {
      const p = state.config.people[Number(t.getAttribute("data-p"))];
      const acc = p && p.accounts[Number(t.getAttribute("data-a"))];
      if (!acc) return;
      const field = t.getAttribute("data-field");
      if (["balance","contribution_amount","contribution_frequency_days","employer_match_pct"].includes(field)) {
        acc[field] = toNumber(t.value, 0);
      } else {
        acc[field] = t.value;
      }
      // Auto-adjust pre-tax default when type changes
      if (field === "account_type") {
        if (acc.account_type === "401k" || acc.account_type === "hsa") acc.is_pre_tax = true;
        if (acc.account_type === "checking") { acc.contribution_amount = 0; }
      }
    }
  }

  function onPeopleClick(e) {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.getAttribute("data-action");
    const pIdx = Number(btn.getAttribute("data-p"));
    if (action === "remove-person") {
      state.config.people.splice(pIdx, 1);
      renderPeople();
    } else if (action === "add-income") {
      const p = state.config.people[pIdx];
      if (!p) return;
      p.income_sources.push({ name: "New income", annual_income: 0, start_date: state.config.scenario.start_date || "", end_date: "" });
      renderPeople();
    } else if (action === "remove-income") {
      const p = state.config.people[pIdx];
      if (!p) return;
      p.income_sources.splice(Number(btn.getAttribute("data-i")), 1);
      renderPeople();
    } else if (action === "add-account") {
      const p = state.config.people[pIdx];
      if (!p) return;
      p.accounts.push({ name: "New account", account_type: "checking", balance: 0, is_liquid: true, contribution_amount: 0, contribution_frequency_days: 14, employer_match_pct: 0, is_pre_tax: false });
      renderPeople();
    } else if (action === "remove-account") {
      const p = state.config.people[pIdx];
      if (!p) return;
      p.accounts.splice(Number(btn.getAttribute("data-a")), 1);
      renderPeople();
    }
  }

  function onExpenseInput(e) {
    const t = e.target;
    const action = t.getAttribute("data-action");
    if (action !== "expense-field" && action !== "expense-check") return;
    const idx = Number(t.getAttribute("data-e"));
    const exp = state.config.expenses[idx];
    if (!exp) return;
    const field = t.getAttribute("data-field");
    if (action === "expense-check") {
      exp[field] = !!t.checked;
    } else if (field === "value" || field === "frequency_days") {
      exp[field] = toNumber(t.value, 0);
    } else {
      exp[field] = t.value;
    }
  }

  function onExpenseClick(e) {
    const btn = e.target.closest("[data-action='remove-expense']");
    if (!btn) return;
    state.config.expenses.splice(Number(btn.getAttribute("data-e")), 1);
    renderExpenses();
  }

  // ---------- Run / Results ----------
  function onRun() {
    try {
      syncScenarioMarketFromInputs();
      const config = readConfigFromForm();
      state.config = config; // normalized
      setStatus("Running simulation...", "");
      // Allow the status to paint before heavy work
      setTimeout(() => {
        try {
          const t0 = performance.now();
          const result = runScenario(config);
          const t1 = performance.now();
          state.lastResult = result;
          renderResults(result);
          const ms = Math.round(t1 - t0);
          setStatus(`Simulation complete in ${ms} ms. Showing results in real 2026 dollars.`, "ok");
        } catch (err) {
          console.error(err);
          setStatus(err.message || "Simulation failed.", "error");
        }
      }, 20);
    } catch (err) {
      console.error(err);
      setStatus(err.message || "Simulation failed.", "error");
    }
  }

  function clearResults() {
    state.lastResult = null;
    $("stat-total-nw").textContent = "$?";
    $("stat-liquid-nw").textContent = "$?";
    $("stat-income").textContent = "$?";
    $("stat-expenses").textContent = "$?";
    $("balances-tbody").innerHTML = '<tr><td colspan="4" class="empty-row">Run the simulation to see balances.</td></tr>';
    $("sim-warnings").className = "sim-warnings";
    $("sim-warnings").innerHTML = "";
    const n = $("networth-chart"); n.getContext("2d").clearRect(0,0,n.width,n.height);
    const c = $("cashflow-chart"); c.getContext("2d").clearRect(0,0,c.width,c.height);
    $("networth-empty").classList.remove("is-hidden");
    $("cashflow-empty").classList.remove("is-hidden");
  }

  function renderResults(result) {
    $("stat-total-nw").textContent = fmtMoney(result.finalTotalReal);
    $("stat-liquid-nw").textContent = fmtMoney(result.finalLiquidReal);
    $("stat-income").textContent = fmtMoney(result.totalIncomeReal);
    $("stat-expenses").textContent = fmtMoney(result.totalExpensesReal);

    // Warnings
    const warnEl = $("sim-warnings");
    if (result.warnings && result.warnings.length) {
      warnEl.className = "sim-warnings has-warnings";
      warnEl.innerHTML = "<strong>Notes:</strong><br>" + result.warnings.map(w => escapeHtml(w)).join("<br>");
    } else {
      warnEl.className = "sim-warnings";
      warnEl.innerHTML = "";
    }

    // Balances
    const tbody = $("balances-tbody");
    if (!result.finalBalances.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-row">No accounts.</td></tr>';
    } else {
      tbody.innerHTML = result.finalBalances.map(b => `
        <tr>
          <td>${escapeHtml(b.person)}</td>
          <td>${escapeHtml(b.account)}</td>
          <td>${escapeHtml(formatAccountType(b.type))}</td>
          <td class="num">${fmtMoney(b.balanceReal)}</td>
        </tr>`).join("");
    }

    renderCharts(result);
  }

  function formatAccountType(t) {
    const map = { checking:"Checking", hysa:"HYSA/Savings", hyse:"HYSA/Savings", hsa:"HSA", roth_ira:"Roth IRA", "401k":"401(k)", brokerage:"Brokerage" };
    return map[t] || t;
  }

  function renderCharts(result) {
    $("networth-empty").classList.toggle("is-hidden", result.historyDates.length > 0);
    $("cashflow-empty").classList.toggle("is-hidden", result.historyDates.length > 0);
    drawLineChart($("networth-chart"), result.historyDates, [
      { label: "Total net worth", color: "#2f6f62", data: result.historyTotal, width: 2.4 },
      { label: "Liquid net worth", color: "#3a7db8", data: result.historyLiquid, width: 2.0, dash: [5,4] },
    ], {});

    drawBarChart($("cashflow-chart"), [
      { label: "Income (net)", value: result.totalIncomeReal, color: "#4f8f7f" },
      { label: "Expenses paid", value: result.totalExpensesReal, color: "#d18a6a" },
    ], {});
  }

  // ---------- Config load/download ----------
  function onDownloadConfig() {
    try {
      syncScenarioMarketFromInputs();
      const config = readConfigFromForm();
      const payload = {
        version: 1,
        saved_at: new Date().toISOString(),
        config: config
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      const safeName = (config.scenario.name || "scenario").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "scenario";
      a.href = URL.createObjectURL(blob);
      a.download = safeName + "-config.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
      setStatus("Config downloaded.", "ok");
    } catch (err) {
      console.error(err);
      setStatus("Could not download config: " + err.message, "error");
    }
  }

  function onLoadConfigFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(String(reader.result));
        state.config = normalizeConfig(raw);
        renderAll();
        clearResults();
        setStatus(`Loaded config "${state.config.scenario.name}".`, "ok");
      } catch (err) {
        console.error(err);
        setStatus("Could not load config: " + err.message, "error");
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  }

  // ---------- Init ----------
  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    loadDefaultConfig();
    // Auto-run the default example so the page is immediately useful
    onRun();
  });

})();
