# Set up a budget and import a statement

The interface is in Russian. This guide keeps the on-screen labels so you can find each action.

## First month

1. Choose the first day of your records. The default is the first day of the current month. Check your opening capital. Enter 0 for a known zero balance and leave unknown card balances blank.
2. In **План** (Plan), review the dates and amounts. Edit the template for future months under **Ещё** (More). The current plan is separate. Obligations with no date still count toward the monthly total.
3. Match income to planned deposits. Mark transfers between your accounts as transfers. If a statement already contains a payment, link it to the plan instead of entering it again.
4. In **Цели** (Goals), check the car loan schedule. Until you enter the exact schedule, the projected increase in savings after three months is an estimate. Compare the forecasts for two and three remaining payments.
5. On a disposable installation, try the [sample CSV](../fixtures/example.csv). Expect three rows, ₽83,000 in credits and ₽619.78 in debits. Check the target account, possible duplicates and totals before applying.
6. For a trip, enter a total or use distance, fuel consumption and price per liter. Review the preview to see how using a spending allowance or a saved goal affects your free budget.

## Daily spending

The home screen calculates a daily allowance from expected income, expenses, upcoming payments and savings goals. Open **Как посчитано** (Calculation) to see the breakdown. **На текущих счетах** shows the actual balance on current accounts. To change several purchase categories together, open **Операции** and choose **Выбрать**.

## T-Bank statements

Catyq supports the original text PDFs for a monthly statement (**Выписка**) and an account activity certificate (**Справка о движении средств**). Scans, damaged files and other layouts may require CSV or XLSX.

1. Open **Выписка**, choose the account and attach the file.
2. Select **Проверить**. Catyq reads the amount in the account currency once and checks credits and debits separately. Review the page, date, time and description in **Строки документа**.
3. Confirm matches and resolve possible duplicates. An unclassified deposit changes the account balance. It counts as budget income once you confirm its type.
4. Check the date range and account. If the import affects a closed month, preview the changes and explicitly confirm reopening it. Find import history and undo under **Счета**.

### Monthly statements and overlapping files

The monthly statement lists cashback separately. Catyq includes it once in credits and reconciles the opening and closing balances. It stores the posting date separately. The purchase date determines the budget period, even when it precedes the statement period. Missing times stay blank.

For overlapping statements, the web action **Оставить ранее загруженные** keeps prior rows with matching descriptions, amounts, purchase dates and posting dates. Review differences in descriptions separately. You can change these decisions before applying.

The selected file goes to your server for processing. The app does not send records to a bank or a third-party service. Unapplied preview data expires after 24 hours. PostgreSQL retains confirmed transactions and their revision history.
