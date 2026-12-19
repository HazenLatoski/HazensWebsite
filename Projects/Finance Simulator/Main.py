import pandas as pd
from datetime import datetime, timedelta
from FinanceSimulator import Person, Account, ExpenseManager, Scenario

# Import your classes here if they are in a separate file (e.g., from simulator import Person, Account, ...)
# For this example, we'll assume they are defined or available in your workspace.

def create_sample_excel_expenses():
    """Helper function to automatically generate a sample expenses.xlsx file if you don't have one."""
    data = {
        'Name': ['Mortgage', 'Groceries', 'Car Insurance', 'Utilities'],
        'Value': [1800.0, 150.0, 120.0, 200.0],
        'Date': ['2026-01-01', '2026-01-01', '2026-01-15', '2026-01-01'],
        'Frequency': ['monthly', 'daily', 'monthly', 'monthly'],
        'AdjustsWithInflation': [False, True, True, True]
    }
    df = pd.DataFrame(data)
    df.to_excel('expenses.xlsx', index=False)
    print("Generated sample 'expenses.xlsx' file successfully!")

def main():
    alice = Person(name="Nicole", age=26, annual_income=95000.0)

    alice.add_account(Account("Main Checking", "checking", 5000.0, is_liquid=True))
    alice.add_account(Account("High-Yield Savings", "hysa", 75000.0, is_liquid=True))
    alice.add_account(Account("Roth IRA", "roth_ira", 10000.0, is_liquid=False))
    alice.add_account(Account("Work 401(k)", "401k", 160.0, is_liquid=False))

    expense_manager = ExpenseManager('expenses.xlsx')
    scenario = Scenario(start_date="2026-11-14", end_date="2100-01-01", inflation_rate=0.03)
    scenario.add_person(alice)
    scenario.set_expense_manager(expense_manager)

    print(f"Starting Net Worth: ${alice.get_total_net_worth():,.2f}")
    scenario.run_simulation()
    
    print(f"Final Nominal Net Worth: ${alice.get_total_net_worth():,.2f}")
    print(f"Final Real Net Worth (2026 Dollars): ${scenario.get_real_net_worth(alice, datetime(2027, 1, 1)):,.2f}")

    # --- POP UP THE NET WORTH GRAPH ---
    scenario.plot_net_worth()

if __name__ == "__main__":
    main()