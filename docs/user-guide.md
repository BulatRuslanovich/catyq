# Set up a budget and import a statement

The interface is in Russian. This guide keeps the on-screen labels so you can find each action.

## First month

1. Choose **Дата сверки** and enter each balance as it appears now, including cash and savings. Enter 0 for a known zero. Leave unknown balances blank. Only known balances contribute to the displayed totals. If the first day is after the first of the month, reports indicate partial coverage.
2. Enter **Оставить в резерве** once for the whole budget. It carries forward until you change it. Allocations to goals describe how you intend to use the reserve. Review any difference under **Как посчитано**. Your monthly savings target tracks planned transfers separately.
3. Enter each salary payment separately. The suggested dates are the 4th and 18th. Set the scholarship date and amount separately. Mark income received before you started as **Уже входит в остаток**. For bills such as internet, use **Уже оплачено до начала учёта**. These choices apply to this month only and create no transactions.
4. Enter the amounts you still want to spend in each category. Check the preview and confirm. To change the template for future months, use **Ещё → Шаблон месяца**. To move one payment, select the month in **План**, open the payment and edit its date. The next month's template keeps its original date.
5. For an estimated bill, enter your best estimate and date. Link actual payments to it. Partial payments leave the difference due. Select **Закрыть по факту** or **Окончательный расчёт** on the last payment to replace the estimate with the total paid. Undoing that transaction restores the outstanding amount.

## Reconcile a running budget

Open **Ещё → Счета → Сверить счета и резерв**. Choose the date and fill only the balances that need updating. Check the operations included in each bank balance. Review the difference and the resulting balances before confirming. Reconciliation preserves transaction history. A manual entry on that date normally counts as new. An imported row for that day normally counts as included. Change the selection if needed. Importing an earlier purchase updates the report without spending the money again.

Transfer between your own accounts by choosing **Перевод** and the destination. If both statements have already been imported, link the two sides. The combined balance, reserve and daily allowance stay the same.

## Daily spending

Open **Как посчитано** on the home screen. Tap a line to review or edit the corresponding records.

- **Доступно сейчас** adds up known balances, then subtracts the reserve and outstanding payments for the month.
- **До конца месяца** includes expected dated income through the last day. Unconfirmed overdue income stays out until confirmed or rescheduled. Divide this forecast by the days left, including today. Catyq rounds a positive allowance down to kopecks and shows zero when there is a deficit.
- **Сверх плана** subtracts remaining category limits from the month-end forecast. Spending within those limits is already part of the daily allowance.
- **В день до зарплаты** includes bills and other income through the day before the next salary, even in January. Enter a date for bills in later months so Catyq can place them before payday. Without a known payday the daily cash flow ends at month end. **Прогноз по дням** checks bills before income on the same day. A card warning can mean you need to move money between accounts. A shortage in the combined budget shows the first date and missing amount.

For example, ₽101,002 on accounts, an ₽80,000 reserve and ₽6,000 rent leave ₽15,002 available now. An expected ₽8,000 scholarship brings the forecast to ₽23,002. On December 19 that gives ₽1,769.38 per day through December 31.

For a trip, enter a total or use distance, fuel consumption and price per liter. Review the preview to see how using a category allowance or a saved goal affects your free budget. To change several purchase categories together, open **Операции** and choose **Выбрать**.

In **Цели**, check the car loan schedule. Until you enter the exact schedule, the projected increase in savings after three months is an estimate. Compare the forecasts for two and three remaining payments.

## T-Bank statements

On a disposable installation, try the [sample CSV](../fixtures/example.csv). Expect three rows, ₽83,000 in credits and ₽619.78 in debits. Check the target account, possible duplicates and totals before applying.

Catyq supports the original text PDFs for a monthly statement (**Выписка**) and an account activity certificate (**Справка о движении средств**). Scans, damaged files and other layouts may require CSV or XLSX.

1. Open **Выписка**, choose the account and attach the file.
2. Select **Проверить**. Catyq reads the amount in the account currency once and checks credits and debits separately. Review the page, date, time and description in **Строки документа**.
3. Confirm matches and resolve possible duplicates. An unclassified deposit changes the account balance only if it falls outside the confirmed balance. It counts as budget income once you confirm its type.
4. Check the date range and account. If the import affects a closed month, preview the changes and explicitly confirm reopening it. Find import history and undo under **Счета**.

### Monthly statements and overlapping files

The monthly statement lists cashback separately. Catyq includes it once in credits and reconciles the opening and closing balances. It stores the posting date separately. The purchase date determines the budget period, even when it precedes the statement period. Missing times stay blank.

For overlapping statements, the web action **Оставить ранее загруженные** keeps prior rows with matching descriptions, amounts, purchase dates and posting dates. Review differences in descriptions separately. You can change these decisions before applying.

The selected file goes to your server for processing. The app does not send records to a bank or a third-party service. Unapplied preview data expires after 24 hours. SQLite retains confirmed transactions and their revision history.
