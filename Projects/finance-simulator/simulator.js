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
    unlockEligibleAccounts(currentDate) {
      // Mark retirement/HSA accounts as liquid when access requirements are met.
      // If a retirement date is set, require retirement as well (matches Python model).
      const retirementOk = (this.retirement_date === null) || this.isRetired(currentDate);
      for (const acc of this.accounts) {
        if (acc.account_type === "401k" || acc.account_type === "roth_ira" || acc.account_type === "roth" || acc.account_type === "trad_ira") {
          if (retirementOk && this.age >= 59.5) acc.is_liquid = true;
        } else if (acc.account_type === "hsa") {
          if (retirementOk && this.age >= 65) acc.is_liquid = true;
        }
      }
    }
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


  // ---------- Simulation (single run) ----------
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

  function percentile(values, q) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a,b) => a-b);
    if (sorted.length === 1) return sorted[0];
    const pos = (clamp(q,0,100) / 100) * (sorted.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    const t = pos - lo;
    return sorted[lo] * (1 - t) + sorted[hi] * t;
  }

  function pickRepresentativeRunIndex(runMetrics, q) {
    if (!runMetrics.length) return 0;
    const sorted = [...runMetrics].sort((a,b) => a.endTotalReal - b.endTotalReal);
    const n = sorted.length;
    const pos = Math.round((clamp(q,0,100) / 100) * (n - 1));
    return sorted[pos].runIndex;
  }

  const DEFAULT_MC_SETTINGS = Object.freeze({
    runs: 10,
    inflation_min: 0.01,
    inflation_max: 0.06,
    hysa_min: 0.02,
    hysa_max: 0.06,
    stock_min: -0.15,
    stock_max: 0.18,
    emergency_amount: 2500,
    emergency_annual_probability: 0.10,
  });

  function makeRng(seed) {
    // Simple seeded RNG (mulberry32) for reproducible-ish variation within a run set.
    let t = (seed >>> 0) || 1;
    return function() {
      t += 0x6D2B79F5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randNormal(rng) {
    // Box-Muller
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  function runScenario(config, options) {
    const opts = options || {};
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

    // Market variation (Monte Carlo)
    const mv = opts.marketVariation || null;
    const varyMarket = !!(mv && mv.enabled);
    const rng = opts.rng || Math.random;
    function rand() { return (typeof rng === "function") ? rng() : Math.random(); }
    function gauss(sd) { return randNormal(rand) * sd; }

    const marketState = { inflation: toNumber(market.inflation_rate, 0), hysa: toNumber(market.hysa_rate, 0), stock: toNumber(market.stock_market_rate, 0) };
    const momentum = { inflation: 0, hysa: 0, stock: 0 };
    if (varyMarket) {
      function startRate(key, minK, maxK, base) {
        let lo = toNumber(mv[minK], base), hi = toNumber(mv[maxK], base);
        if (hi < lo) { const t = lo; lo = hi; hi = t; }
        const mid = (lo + hi) / 2;
        let r = base;
        if (r < lo || r > hi) r = mid;
        return clamp(r, lo, hi);
      }
      marketState.inflation = startRate("inflation","inflation_min","inflation_max", marketState.inflation);
      marketState.hysa = startRate("hysa","hysa_min","hysa_max", marketState.hysa);
      marketState.stock = startRate("stock","stock_min","stock_max", marketState.stock);
      momentum.inflation = gauss(0.0004);
      momentum.hysa = gauss(0.0003);
      momentum.stock = gauss(0.004);
    }

    function perturbMarketMonthly() {
      const specs = [
        ["inflation","inflation_min","inflation_max", 0.0012, 0.00035, 0.82, 0.04, 0.006, marketState.inflation],
        ["hysa","hysa_min","hysa_max", 0.0008, 0.00020, 0.88, 0.03, 0.004, marketState.hysa],
        ["stock","stock_min","stock_max", 0.018, 0.0045, 0.70, 0.02, 0.08, marketState.stock],
      ];
      for (const [key, minK, maxK, shockSd, momSd, momDecay, pullStrength, maxJump] of specs) {
        const base = key === "stock" ? toNumber(market.stock_market_rate,0) : toNumber(market[key+"_rate"] ?? market[key], 0);
        let lo = toNumber(mv[minK], base), hi = toNumber(mv[maxK], base);
        if (hi < lo) { const t = lo; lo = hi; hi = t; }
        const anchor = (lo + hi) / 2;
        const cur = marketState[key];
        let mom = (momDecay * (momentum[key] || 0)) + gauss(momSd);
        const pull = (anchor - cur) * pullStrength;
        const shock = gauss(shockSd);
        let nxt = cur + pull + mom + shock;
        nxt = clamp(nxt, cur - maxJump, cur + maxJump);
        if (nxt < lo) { nxt = lo + (lo - nxt) * 0.35; mom = Math.abs(mom) * 0.4; }
        else if (nxt > hi) { nxt = hi - (nxt - hi) * 0.35; mom = -Math.abs(mom) * 0.4; }
        nxt = clamp(nxt, lo, hi);
        momentum[key] = mom;
        marketState[key] = nxt;
      }
    }

    const emergency = opts.emergencyExpense || { annual_probability: 0, amount: 0 };
    const emergencyAnnualProb = clamp(toNumber(emergency.annual_probability, 0), 0, 1);
    const emergencyAmount = Math.max(0, toNumber(emergency.amount, 0));
    const emergencyDailyProb = (emergencyAnnualProb > 0) ? (1 - Math.pow(1 - emergencyAnnualProb, 1 / 365.25)) : 0;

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

    recordHistory(currentDate);

    const maxDays = 40000; // safety guard
    let dayCount = 0;
    let lastMonthKey = `${currentDate.getFullYear()}-${currentDate.getMonth()}`;

    while (currentDate <= endDate) {
      if (++dayCount > maxDays) { warn("Simulation stopped: exceeded maximum day count."); break; }
      const daysSinceSimStart = daysBetween(startDate, currentDate);
      const inflationFactor = inflationIndex;

      const monthKey = `${currentDate.getFullYear()}-${currentDate.getMonth()}`;
      if (varyMarket && monthKey !== lastMonthKey) {
        perturbMarketMonthly();
        lastMonthKey = monthKey;
      }

      const inflationRate = marketState.inflation;
      const hysaRate = marketState.hysa;
      const stockRate = marketState.stock;

      const dailyHysaMultiplier = Math.pow(1 + hysaRate, 1 / 365.25);
      const dailyStockMultiplier = Math.pow(1 + stockRate, 1 / 365.25);
      const dailyInflationMultiplier = Math.pow(1 + inflationRate, 1 / 365.25);

      // 1. Age + growth + account access unlocks
      for (const person of people) {
        person.age += 1 / 365.25;
        person.unlockEligibleAccounts(currentDate);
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
      const paydayPlan = new Map();

      if (isPayday) {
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

      // 3b. Random emergency expense (post-tax cash need)
      if (emergencyDailyProb > 0 && rand() < emergencyDailyProb) {
        const emergencyNominal = emergencyAmount * inflationFactor;
        const res = household.processExpense(emergencyNominal);
        const deflatorNow = realDeflatorIndex > 0 ? realDeflatorIndex : 1;
        totalExpensesReal += res.paid / deflatorNow;
        for (const w of res.warnings) warn(`${fmtDateInput(currentDate)} (Emergency Expense): ${w}`);
      }

      // 4. Record history monthly (1st of month) + end to keep chart light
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
    const deflatorEnd = Math.pow(1 + baseInflation, daysBetween(new Date(2026,0,1), endDate) / 365.25);
    const finalBalances = [];
    for (const p of people) {
      for (const a of p.accounts) {
        finalBalances.push({
          person: p.name,
          account: a.name,
          type: a.account_type,
          balanceReal: a.balance / deflatorEnd,
          balanceNominal: a.balance,
        });
      }
    }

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

  // ---------- Monte Carlo ----------
  function runMonteCarlo(config, settings) {
    const s = Object.assign({}, DEFAULT_MC_SETTINGS, settings || {});
    const runs = Math.max(1, Math.round(s.runs));
    const base = normalizeConfig(config);

    const results = [];
    for (let i = 0; i < runs; i++) {
      const rng = makeRng((Date.now() ^ (i * 2654435761)) >>> 0);
      const res = runScenario(base, {
        rng,
        marketVariation: {
          enabled: true,
          inflation_min: s.inflation_min, inflation_max: s.inflation_max,
          hysa_min: s.hysa_min, hysa_max: s.hysa_max,
          stock_min: s.stock_min, stock_max: s.stock_max,
        },
        emergencyExpense: {
          amount: s.emergency_amount,
          annual_probability: s.emergency_annual_probability,
        }
      });
      results.push(res);
    }

    // Use the first run's dates as the reference timeline.
    const dates = results[0].historyDates;
    const n = dates.length;
    // Align series to reference length (they should match given same start/end/sampling).
    function align(series) {
      if (series.length === n) return series;
      if (series.length > n) return series.slice(0, n);
      const out = series.slice();
      while (out.length < n) out.push(out.length ? out[out.length - 1] : 0);
      return out;
    }

    const totalRuns = results.map(r => align(r.historyTotal));
    const liquidRuns = results.map(r => align(r.historyLiquid));

    const totalP25 = [], totalP50 = [], totalP75 = [];
    const liquidP25 = [], liquidP50 = [], liquidP75 = [];
    for (let t = 0; t < n; t++) {
      const totals = totalRuns.map(run => run[t]);
      const liquids = liquidRuns.map(run => run[t]);
      totalP25.push(percentile(totals, 25));
      totalP50.push(percentile(totals, 50));
      totalP75.push(percentile(totals, 75));
      liquidP25.push(percentile(liquids, 25));
      liquidP50.push(percentile(liquids, 50));
      liquidP75.push(percentile(liquids, 75));
    }

    const runMetrics = results.map((r, i) => ({ runIndex: i, endTotalReal: r.finalTotalReal, endLiquidReal: r.finalLiquidReal }));
    const medianIdx = pickRepresentativeRunIndex(runMetrics, 50);
    const p25Idx = pickRepresentativeRunIndex(runMetrics, 25);
    const p75Idx = pickRepresentativeRunIndex(runMetrics, 75);

    return {
      settings: s,
      runsCount: runs,
      dates,
      totalP25, totalP50, totalP75,
      liquidP25, liquidP50, liquidP75,
      totalRuns, liquidRuns,
      runMetrics,
      representative: {
        median: medianIdx,
        p25: p25Idx,
        p75: p75Idx,
      },
      medianResult: results[medianIdx],
      results,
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

    const allValues = [];
    for (const s of series) for (const v of s.data) if (Number.isFinite(v)) allValues.push(v);
    if (opts && opts.bands) {
      for (const b of opts.bands) {
        for (const v of b.upper) if (Number.isFinite(v)) allValues.push(v);
        for (const v of b.lower) if (Number.isFinite(v)) allValues.push(v);
      }
    }
    let minY = Math.min(0, ...allValues);
    let maxY = Math.max(1, ...allValues);
    if (minY === maxY) { maxY = minY + 1; }
    const range = maxY - minY;
    maxY += range * 0.08;
    minY -= range * 0.04;
    if (minY > 0 && (opts && opts.forceZero !== false)) minY = 0;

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

    // bands
    if (opts && opts.bands) {
      for (const b of opts.bands) {
        if (!b.upper || !b.lower || b.upper.length !== b.lower.length) continue;
        ctx.beginPath();
        for (let i = 0; i < b.upper.length; i++) {
          const x = xFor(i);
          const y = yFor(b.upper[i]);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        for (let i = b.lower.length - 1; i >= 0; i--) {
          const x = xFor(i);
          const y = yFor(b.lower[i]);
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = b.color || "rgba(47,111,98,0.12)";
        ctx.fill();
      }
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

  function renderLegend(container, items) {
    container.innerHTML = items.map(it => `
      <span class="legend-item">
        <span class="legend-swatch ${it.dash ? "is-dash" : ""} ${it.band ? "is-band" : ""}" style="--swatch:${it.color};"></span>
        <span>${escapeHtml(it.label)}</span>
      </span>`).join("");
  }

  // ---------- UI / App ----------
  let state = {
    config: normalizeConfig(DEFAULT_CONFIG),
    selectedPersonIndex: 0,
    lastResult: null,       // single-run result
    lastMonteCarlo: null,   // monte carlo bundle
    lastMode: "single",     // "single" | "monte-carlo"
  };

  function $(id) { return document.getElementById(id); }

  function setStatus(msg, kind) {
    const el = $("sim-status");
    if (!el) return;
    el.textContent = msg;
    el.className = "sim-status" + (kind === "error" ? " is-error" : kind === "ok" ? " is-ok" : "");
  }

  function getRunMode() {
    const mc = $("mode-monte-carlo");
    return (mc && mc.checked) ? "monte-carlo" : "single";
  }

  function loadDefaultConfig() {
    state.config = normalizeConfig(DEFAULT_CONFIG);
    state.selectedPersonIndex = 0;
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
    renderIncome();
    renderAccounts();
    renderExpenses();
    syncModeUI();
  }

  function readConfigFromForm() {
    const c = deepClone(state.config);
    c.scenario.name = $("scenario-name").value.trim() || "Scenario";
    c.scenario.start_date = $("start-date").value;
    c.scenario.end_date = $("end-date").value;
    c.market.inflation_rate = toNumber($("inflation-rate").value, 0) / 100;
    c.market.hysa_rate = toNumber($("hysa-rate").value, 0) / 100;
    c.market.stock_market_rate = toNumber($("stock-rate").value, 0) / 100;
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

  function getSelectedPerson() {
    const people = state.config.people || [];
    if (!people.length) return null;
    if (state.selectedPersonIndex < 0) state.selectedPersonIndex = 0;
    if (state.selectedPersonIndex >= people.length) state.selectedPersonIndex = people.length - 1;
    return people[state.selectedPersonIndex] || null;
  }

  // ---------- Render People (matrix) ----------
  function renderPeople() {
    const tbody = $("people-tbody");
    const people = state.config.people || [];
    const emptyHint = $("people-empty-hint");
    if (!people.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-row">No people yet. Add a person to get started.</td></tr>';
      if (emptyHint) emptyHint.style.display = "block";
      return;
    }
    if (emptyHint) emptyHint.style.display = "none";

    tbody.innerHTML = people.map((p, pIdx) => {
      const selected = pIdx === state.selectedPersonIndex;
      return `
      <tr class="selectable-row ${selected ? "is-selected" : ""}" data-action="select-person" data-p="${pIdx}">
        <td><input class="table-input" data-action="person-field" data-p="${pIdx}" data-field="name" value="${escapeHtml(p.name)}" placeholder="Name"></td>
        <td><input class="table-input num" type="number" min="0" step="1" data-action="person-field" data-p="${pIdx}" data-field="age" value="${escapeHtml(p.age)}"></td>
        <td><input class="table-input" type="date" data-action="person-field" data-p="${pIdx}" data-field="retirement_date" value="${escapeHtml(p.retirement_date || "")}"></td>
        <td>
          <select class="table-input" data-action="person-field" data-p="${pIdx}" data-field="filing_status">
            <option value="single" ${p.filing_status !== "married_filing_jointly" ? "selected" : ""}>Single</option>
            <option value="married_filing_jointly" ${p.filing_status === "married_filing_jointly" ? "selected" : ""}>Married filing jointly</option>
          </select>
        </td>
        <td><input class="table-input" data-action="person-field" data-p="${pIdx}" data-field="spouse_name" value="${escapeHtml(p.spouse_name || "")}" placeholder="Spouse name" ${p.filing_status === "married_filing_jointly" ? "" : "disabled"}></td>
        <td class="row-actions">
          <button type="button" class="mini-btn danger" data-action="remove-person" data-p="${pIdx}">Remove</button>
        </td>
      </tr>`;
    }).join("");
  }

  function renderIncome() {
    const tbody = $("income-tbody");
    const p = getSelectedPerson();
    const sub = $("income-panel-subtext");
    if (!p) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-row">Add a person to edit income sources.</td></tr>';
      if (sub) sub.textContent = "Select a person above to view and edit their income sources.";
      return;
    }
    if (sub) sub.textContent = `Income sources for ${p.name || "selected person"}.`;
    const items = p.income_sources || [];
    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-row">No income sources for this person.</td></tr>';
      return;
    }
    tbody.innerHTML = items.map((inc, iIdx) => `
      <tr>
        <td><input class="table-input" data-action="income-field" data-i="${iIdx}" data-field="name" value="${escapeHtml(inc.name)}"></td>
        <td><input class="table-input num" type="number" min="0" step="100" data-action="income-field" data-i="${iIdx}" data-field="annual_income" value="${escapeHtml(inc.annual_income)}"></td>
        <td><input class="table-input" type="date" data-action="income-field" data-i="${iIdx}" data-field="start_date" value="${escapeHtml(inc.start_date || "")}"></td>
        <td><input class="table-input" type="date" data-action="income-field" data-i="${iIdx}" data-field="end_date" value="${escapeHtml(inc.end_date || "")}"></td>
        <td class="row-actions"><button type="button" class="mini-btn danger" data-action="remove-income" data-i="${iIdx}">Remove</button></td>
      </tr>`).join("");
  }

  function renderAccounts() {
    const tbody = $("accounts-tbody");
    const p = getSelectedPerson();
    const sub = $("accounts-panel-subtext");
    if (!p) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-row">Add a person to edit accounts.</td></tr>';
      if (sub) sub.textContent = "Select a person above to view and edit their accounts.";
      return;
    }
    if (sub) sub.textContent = `Accounts for ${p.name || "selected person"}. Liquid accounts can be used freely for expenses; non-liquid 401(k)/Roth/HSA may incur penalties before access age (and auto-unlock when eligible).`;
    const items = p.accounts || [];
    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-row">No accounts for this person.</td></tr>';
      return;
    }
    tbody.innerHTML = items.map((a, aIdx) => `
      <tr>
        <td><input class="table-input" data-action="account-field" data-a="${aIdx}" data-field="name" value="${escapeHtml(a.name)}"></td>
        <td>
          <select class="table-input" data-action="account-field" data-a="${aIdx}" data-field="account_type">
            ${accountTypeOptions(a.account_type)}
          </select>
        </td>
        <td><input class="table-input num" type="number" step="100" data-action="account-field" data-a="${aIdx}" data-field="balance" value="${escapeHtml(a.balance)}"></td>
        <td><input class="table-input num" type="number" step="50" min="0" data-action="account-field" data-a="${aIdx}" data-field="contribution_amount" value="${escapeHtml(a.contribution_amount)}"></td>
        <td><input class="table-input num" type="number" step="1" min="1" data-action="account-field" data-a="${aIdx}" data-field="contribution_frequency_days" value="${escapeHtml(a.contribution_frequency_days)}"></td>
        <td><input class="table-input num" type="number" step="0.01" min="0" data-action="account-field" data-a="${aIdx}" data-field="employer_match_pct" value="${escapeHtml(a.employer_match_pct)}" ${a.account_type === "401k" ? "" : "disabled"} title="401(k) employer match (decimal, e.g. 0.5 for 50%)"></td>
        <td style="text-align:center;"><input class="table-check" type="checkbox" data-action="account-check" data-a="${aIdx}" data-field="is_pre_tax" ${a.is_pre_tax ? "checked" : ""}></td>
        <td style="text-align:center;"><input class="table-check" type="checkbox" data-action="account-check" data-a="${aIdx}" data-field="is_liquid" ${a.is_liquid ? "checked" : ""}></td>
        <td class="row-actions"><button type="button" class="mini-btn danger" data-action="remove-account" data-a="${aIdx}">Remove</button></td>
      </tr>`).join("");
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
        <td class="row-actions"><button type="button" class="mini-btn danger" data-action="remove-expense" data-e="${idx}">Remove</button></td>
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
      state.selectedPersonIndex = state.config.people.length - 1;
      renderPeople();
      renderIncome();
      renderAccounts();
    });

    $("add-income-btn").addEventListener("click", () => {
      const p = getSelectedPerson();
      if (!p) { setStatus("Add a person first.", "error"); return; }
      p.income_sources.push({ name: "New income", annual_income: 0, start_date: state.config.scenario.start_date || "", end_date: "" });
      renderIncome();
    });

    $("add-account-btn").addEventListener("click", () => {
      const p = getSelectedPerson();
      if (!p) { setStatus("Add a person first.", "error"); return; }
      p.accounts.push({ name: "New account", account_type: "checking", balance: 0, is_liquid: true, contribution_amount: 0, contribution_frequency_days: 14, employer_match_pct: 0, is_pre_tax: false });
      renderAccounts();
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

    // Mode toggles
    $("mode-single").addEventListener("change", syncModeUI);
    $("mode-monte-carlo").addEventListener("change", syncModeUI);

    // Delegation
    $("people-tbody").addEventListener("input", onPeopleInput);
    $("people-tbody").addEventListener("change", onPeopleInput);
    $("people-tbody").addEventListener("click", onPeopleClick);

    $("income-tbody").addEventListener("input", onIncomeInput);
    $("income-tbody").addEventListener("change", onIncomeInput);
    $("income-tbody").addEventListener("click", onIncomeClick);

    $("accounts-tbody").addEventListener("input", onAccountInput);
    $("accounts-tbody").addEventListener("change", onAccountInput);
    $("accounts-tbody").addEventListener("click", onAccountClick);

    $("expenses-tbody").addEventListener("input", onExpenseInput);
    $("expenses-tbody").addEventListener("change", onExpenseInput);
    $("expenses-tbody").addEventListener("click", onExpenseClick);

    ["scenario-name","start-date","end-date","inflation-rate","hysa-rate","stock-rate"].forEach(id => {
      $(id).addEventListener("input", syncScenarioMarketFromInputs);
      $(id).addEventListener("change", syncScenarioMarketFromInputs);
    });

    window.addEventListener("resize", () => {
      if (state.lastMode === "monte-carlo" && state.lastMonteCarlo) renderMonteCarloCharts(state.lastMonteCarlo);
      else if (state.lastResult) renderSingleCharts(state.lastResult);
    });
  }

  function syncModeUI() {
    const mode = getRunMode();
    const note = $("mc-defaults-note");
    if (note) note.style.display = mode === "monte-carlo" ? "block" : "none";
    const btn = $("run-sim-btn");
    if (btn) btn.textContent = mode === "monte-carlo" ? "Run 10-Run Monte Carlo" : "Run Simulation";
  }

  function onPeopleInput(e) {
    const t = e.target;
    if (t.getAttribute("data-action") !== "person-field") return;
    const p = state.config.people[Number(t.getAttribute("data-p"))];
    if (!p) return;
    const field = t.getAttribute("data-field");
    if (field === "age") p[field] = toNumber(t.value, p.age);
    else p[field] = t.value;

    if (field === "name" && Number(t.getAttribute("data-p")) === state.selectedPersonIndex) {
      renderIncome(); renderAccounts(); // refresh subtitles
    }
    if (field === "filing_status") {
      // enable/disable spouse input in this row
      const row = t.closest("tr");
      if (row) {
        const spouseInput = row.querySelector('[data-field="spouse_name"]');
        if (spouseInput) spouseInput.disabled = p.filing_status !== "married_filing_jointly";
      }
      if (p.filing_status !== "married_filing_jointly") p.spouse_name = "";
    }
  }

  function onPeopleClick(e) {
    const removeBtn = e.target.closest('[data-action="remove-person"]');
    if (removeBtn) {
      const idx = Number(removeBtn.getAttribute("data-p"));
      state.config.people.splice(idx, 1);
      if (state.selectedPersonIndex >= state.config.people.length) state.selectedPersonIndex = Math.max(0, state.config.people.length - 1);
      renderPeople(); renderIncome(); renderAccounts();
      return;
    }
    const row = e.target.closest('tr[data-action="select-person"]');
    if (!row) return;
    // Don't hijack clicks on inputs/buttons inside the row except to select row
    const idx = Number(row.getAttribute("data-p"));
    if (!Number.isNaN(idx) && idx !== state.selectedPersonIndex) {
      state.selectedPersonIndex = idx;
      renderPeople(); renderIncome(); renderAccounts();
    }
  }

  function onIncomeInput(e) {
    const t = e.target;
    if (t.getAttribute("data-action") !== "income-field") return;
    const p = getSelectedPerson();
    const inc = p && p.income_sources[Number(t.getAttribute("data-i"))];
    if (!inc) return;
    const field = t.getAttribute("data-field");
    inc[field] = (field === "annual_income") ? toNumber(t.value, 0) : t.value;
  }
  function onIncomeClick(e) {
    const btn = e.target.closest('[data-action="remove-income"]');
    if (!btn) return;
    const p = getSelectedPerson();
    if (!p) return;
    p.income_sources.splice(Number(btn.getAttribute("data-i")), 1);
    renderIncome();
  }

  function onAccountInput(e) {
    const t = e.target;
    const action = t.getAttribute("data-action");
    if (action !== "account-field" && action !== "account-check") return;
    const p = getSelectedPerson();
    const acc = p && p.accounts[Number(t.getAttribute("data-a"))];
    if (!acc) return;
    const field = t.getAttribute("data-field");
    if (action === "account-check") {
      acc[field] = !!t.checked;
      return;
    }
    if (["balance","contribution_amount","contribution_frequency_days","employer_match_pct"].includes(field)) {
      acc[field] = toNumber(t.value, 0);
    } else {
      acc[field] = t.value;
    }
    if (field === "account_type") {
      if (acc.account_type === "401k" || acc.account_type === "hsa") acc.is_pre_tax = true;
      if (acc.account_type !== "401k") acc.employer_match_pct = 0;
      if (acc.account_type === "checking") acc.contribution_amount = 0;
      renderAccounts(); // refresh disabled states
    }
  }
  function onAccountClick(e) {
    const btn = e.target.closest('[data-action="remove-account"]');
    if (!btn) return;
    const p = getSelectedPerson();
    if (!p) return;
    p.accounts.splice(Number(btn.getAttribute("data-a")), 1);
    renderAccounts();
  }

  function onExpenseInput(e) {
    const t = e.target;
    const action = t.getAttribute("data-action");
    if (action !== "expense-field" && action !== "expense-check") return;
    const idx = Number(t.getAttribute("data-e"));
    const exp = state.config.expenses[idx];
    if (!exp) return;
    const field = t.getAttribute("data-field");
    if (action === "expense-check") exp[field] = !!t.checked;
    else if (field === "value" || field === "frequency_days") exp[field] = toNumber(t.value, 0);
    else exp[field] = t.value;
  }
  function onExpenseClick(e) {
    const btn = e.target.closest('[data-action="remove-expense"]');
    if (!btn) return;
    state.config.expenses.splice(Number(btn.getAttribute("data-e")), 1);
    renderExpenses();
  }

  // ---------- Run / Results ----------
  function onRun() {
    try {
      syncScenarioMarketFromInputs();
      const config = readConfigFromForm();
      state.config = config;
      const mode = getRunMode();
      state.lastMode = mode;

      if (mode === "monte-carlo") {
        setStatus("Running 10-run Monte Carlo simulation...", "");
        setTimeout(() => {
          try {
            const t0 = performance.now();
            const mc = runMonteCarlo(config, DEFAULT_MC_SETTINGS);
            const t1 = performance.now();
            state.lastMonteCarlo = mc;
            state.lastResult = mc.medianResult;
            renderMonteCarloResults(mc);
            setStatus(`Monte Carlo complete (${mc.runsCount} runs) in ${Math.round(t1-t0)} ms. Charts show all-run distribution; other results show the median end-net-worth run.`, "ok");
          } catch (err) {
            console.error(err);
            setStatus(err.message || "Monte Carlo simulation failed.", "error");
          }
        }, 30);
      } else {
        setStatus("Running simulation...", "");
        setTimeout(() => {
          try {
            const t0 = performance.now();
            const result = runScenario(config);
            const t1 = performance.now();
            state.lastResult = result;
            state.lastMonteCarlo = null;
            renderSingleResults(result);
            setStatus(`Simulation complete in ${Math.round(t1-t0)} ms. Showing results in real 2026 dollars.`, "ok");
          } catch (err) {
            console.error(err);
            setStatus(err.message || "Simulation failed.", "error");
          }
        }, 20);
      }
    } catch (err) {
      console.error(err);
      setStatus(err.message || "Simulation failed.", "error");
    }
  }

  function clearResults() {
    state.lastResult = null;
    state.lastMonteCarlo = null;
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
    $("networth-legend").innerHTML = "";
    $("results-subtext").textContent = "Run the simulation to see projections. Values are shown in real 2026 dollars.";
    $("networth-chart-note").textContent = "Real 2026 dollars";
    $("cashflow-chart-note").textContent = "Cumulative, real 2026 dollars";
    $("balances-subtext").textContent = "End-of-simulation balances per account (real 2026 dollars).";
  }

  function renderSingleResults(result) {
    $("results-subtext").textContent = "Single-run projection. Values are shown in real 2026 dollars.";
    $("networth-chart-note").textContent = "Single run (real 2026 dollars)";
    $("cashflow-chart-note").textContent = "Single run, cumulative (real 2026 dollars)";
    $("balances-subtext").textContent = "End-of-simulation balances per account (real 2026 dollars).";
    renderSummary(result);
    renderBalances(result.finalBalances);
    renderWarnings(result.warnings, null);
    renderSingleCharts(result);
  }

  function renderMonteCarloResults(mc) {
    const median = mc.medianResult;
    $("results-subtext").textContent = `Monte Carlo (${mc.runsCount} runs). Summary values below use the median end-net-worth run (real 2026 dollars).`;
    $("networth-chart-note").textContent = `Monte Carlo: median line + 25th?75th percentile band (${mc.runsCount} runs)`;
    $("cashflow-chart-note").textContent = "Median end-net-worth run (cumulative, real 2026 dollars)";
    $("balances-subtext").textContent = "End-of-simulation balances for the median end-net-worth run (real 2026 dollars).";
    renderSummary(median);
    renderBalances(median.finalBalances);
    renderWarnings(median.warnings, mc);
    renderMonteCarloCharts(mc);
  }

  function renderSummary(result) {
    $("stat-total-nw").textContent = fmtMoney(result.finalTotalReal);
    $("stat-liquid-nw").textContent = fmtMoney(result.finalLiquidReal);
    $("stat-income").textContent = fmtMoney(result.totalIncomeReal);
    $("stat-expenses").textContent = fmtMoney(result.totalExpensesReal);
  }

  function renderBalances(finalBalances) {
    const tbody = $("balances-tbody");
    if (!finalBalances || !finalBalances.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-row">No accounts.</td></tr>';
      return;
    }
    tbody.innerHTML = finalBalances.map(b => `
      <tr>
        <td>${escapeHtml(b.person)}</td>
        <td>${escapeHtml(b.account)}</td>
        <td>${escapeHtml(formatAccountType(b.type))}</td>
        <td class="num">${fmtMoney(b.balanceReal)}</td>
      </tr>`).join("");
  }

  function renderWarnings(warnings, mc) {
    const warnEl = $("sim-warnings");
    const parts = [];
    if (mc) {
      const ends = mc.runMetrics.map(m => m.endTotalReal);
      const min = Math.min(...ends);
      const max = Math.max(...ends);
      const med = percentile(ends, 50);
      parts.push(`<strong>Monte Carlo summary (${mc.runsCount} runs, median end-net-worth run shown):</strong> End total net worth range ${escapeHtml(fmtMoney(min))} to ${escapeHtml(fmtMoney(max))} (median ${escapeHtml(fmtMoney(med))}).`);
    }
    if (warnings && warnings.length) {
      parts.push(`<strong>Notes from selected run:</strong><br>${warnings.map(w => escapeHtml(w)).join("<br>")}`);
    }
    if (parts.length) {
      warnEl.className = "sim-warnings has-warnings";
      warnEl.innerHTML = parts.join("<br><br>");
    } else {
      warnEl.className = "sim-warnings";
      warnEl.innerHTML = "";
    }
  }

  function formatAccountType(t) {
    const map = { checking:"Checking", hysa:"HYSA/Savings", hyse:"HYSA/Savings", hsa:"HSA", roth_ira:"Roth IRA", "401k":"401(k)", brokerage:"Brokerage" };
    return map[t] || t;
  }

  function renderSingleCharts(result) {
    $("networth-empty").classList.toggle("is-hidden", result.historyDates.length > 0);
    $("cashflow-empty").classList.toggle("is-hidden", result.historyDates.length > 0);
    drawLineChart($("networth-chart"), result.historyDates, [
      { label: "Total net worth", color: "#2f6f62", data: result.historyTotal, width: 2.4 },
      { label: "Liquid net worth", color: "#3a7db8", data: result.historyLiquid, width: 2.0, dash: [5,4] },
    ], {});
    renderLegend($("networth-legend"), [
      { label: "Total net worth", color: "#2f6f62" },
      { label: "Liquid net worth", color: "#3a7db8", dash: true },
    ]);
    drawBarChart($("cashflow-chart"), [
      { label: "Income (net)", value: result.totalIncomeReal, color: "#4f8f7f" },
      { label: "Expenses paid", value: result.totalExpensesReal, color: "#d18a6a" },
    ], {});
  }

  function renderMonteCarloCharts(mc) {
    $("networth-empty").classList.toggle("is-hidden", mc.dates.length > 0);
    $("cashflow-empty").classList.toggle("is-hidden", mc.dates.length > 0);
    drawLineChart($("networth-chart"), mc.dates, [
      { label: "Total net worth (median)", color: "#2f6f62", data: mc.totalP50, width: 2.6 },
      { label: "Liquid net worth (median)", color: "#3a7db8", data: mc.liquidP50, width: 2.0, dash: [5,4] },
    ], {
      bands: [
        { lower: mc.totalP25, upper: mc.totalP75, color: "rgba(47, 111, 98, 0.16)" },
        { lower: mc.liquidP25, upper: mc.liquidP75, color: "rgba(58, 125, 184, 0.12)" },
      ]
    });
    renderLegend($("networth-legend"), [
      { label: "Total net worth (median)", color: "#2f6f62" },
      { label: "Total 25th?75th percentile band", color: "rgba(47, 111, 98, 0.28)", band: true },
      { label: "Liquid net worth (median)", color: "#3a7db8", dash: true },
      { label: "Liquid 25th?75th percentile band", color: "rgba(58, 125, 184, 0.24)", band: true },
    ]);
    // Other chart uses median run
    const median = mc.medianResult;
    drawBarChart($("cashflow-chart"), [
      { label: "Income (net)", value: median.totalIncomeReal, color: "#4f8f7f" },
      { label: "Expenses paid", value: median.totalExpensesReal, color: "#d18a6a" },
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
        state.selectedPersonIndex = 0;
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
    // Auto-run the default example as a single simulation so the page is immediately useful
    $("mode-single").checked = true;
    syncModeUI();
    onRun();
  });

})();
