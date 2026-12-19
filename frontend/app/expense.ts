import { cents } from "./money";
import type { Draft } from "./models";
import type { Row } from "./schema";
export function expenseData(f: Draft, rows: Row[]) {
  const original =
    f.kind === "refund" ? rows.find((t) => t.id === f.original) : null;
  return {
    ...f,
    id: f.id || undefined,
    final_payment: !!f.itemId && !f.split && !!f.final_payment,
    after_check: f.id ? f.after_check : !f.alreadyIncluded,
    name: f.name || f.category,
    amount:
      cents(f.amount) *
      (f.kind === "expense" || (f.kind === "transfer" && !f.incoming) ? -1 : 1),
    category: original?.category || f.category,
    item: f.itemId || "",
    peer: f.kind === "transfer" ? f.peer || "" : "",
    funded: cents(f.funded),
    parts: f.split
      ? [
          {
            amount: cents(f.first),
            category: f.category,
            item: f.itemId,
          },
          {
            amount: cents(f.amount) - cents(f.first),
            category: f.second,
          },
        ]
      : f.parts || [],
  };
}
