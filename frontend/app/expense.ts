import { cents } from "./money";
import type { Draft } from "./models";
import type { Row } from "./schema";

// A repeat is a new manual entry. Never copy a bank identifier or a link
// to an existing pair of transfers, even if the statement supplied them.
export function repeatTransaction(
  row: Partial<Row>,
  rows: Row[],
): Partial<Row> {
  const { kind, account, category, amount, name, note } = row;
  return {
    kind,
    account,
    category,
    amount,
    name,
    note,
    peer:
      kind === "transfer"
        ? row.peer || rows.find((other) => other.id === row.original)?.account
        : undefined,
    original: kind === "refund" ? row.original : undefined,
  };
}

export function expenseData(f: Draft, rows: Row[]) {
  const total = cents(f.amount);
  if (total <= 0) throw Error("Сумма операции должна быть больше нуля");
  let parts = f.parts ?? [];
  if (f.split) {
    const first = cents(f.first);
    if (first <= 0 || first >= total)
      throw Error("Первая часть должна быть больше нуля и меньше суммы чека");
    if (!f.second?.trim()) throw Error("Укажите категорию остатка");
    parts = [
      {
        ...parts[0],
        amount: first,
        category: f.category ?? "",
        item: f.itemId,
      },
      { ...parts[1], amount: total - first, category: f.second.trim() },
    ];
  } else if (parts.length === 2) {
    // The form edits two-part receipts. Preserve longer imported splits.
    parts = [];
  }
  const original =
    f.kind === "refund" ? rows.find((t) => t.id === f.original) : null;
  return {
    ...f,
    id: f.id || undefined,
    final_payment: !!f.itemId && !f.split && !!f.final_payment,
    after_check: f.id ? f.after_check : !f.alreadyIncluded,
    name: f.name || f.category,
    amount:
      total *
      (f.kind === "expense" || (f.kind === "transfer" && !f.incoming) ? -1 : 1),
    category: original?.category || f.category,
    item: f.itemId || "",
    peer: f.kind === "transfer" ? f.peer || "" : "",
    goal: f.split ? "" : f.goal,
    funded: !f.split && f.goal ? cents(f.funded) : 0,
    parts,
  };
}
