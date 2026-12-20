import { shift } from "./dates";
import type { Draft } from "./models";
import { cents } from "./money";
import type { Report } from "./schema";

type Payment = { date: string; amount: number };
const input = (n?: number | null) =>
  n == null ? "" : String(n / 100).replace(".", ",");

// Anchor each month to the original day, even after a shorter month.
function due(month: string, day: number) {
  const last = new Date(
    Date.UTC(+month.slice(0, 4), +month.slice(5), 0),
  ).getUTCDate();
  return month + "-" + String(Math.min(day, last)).padStart(2, "0");
}

function validDate(date: string) {
  const parsed = new Date(date + "T00:00:00Z");
  return (
    date >= "1900-01-01" &&
    date <= "2199-12-31" &&
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}

export function installments(
  debt: number,
  monthly: number,
  first: string,
): Payment[] {
  if (debt <= 0 || monthly <= 0)
    throw Error("Укажите остаток и платёж больше нуля");
  if (!validDate(first)) throw Error("Укажите дату ближайшего взноса");
  const count = Math.ceil(debt / monthly);
  if (count > 1200)
    throw Error("Слишком много платежей. Проверьте сумму взноса");
  const day = +first.slice(8);
  return Array.from({ length: count }, (_, i) => {
    const date = due(shift(first.slice(0, 7), i), day);
    if (date > "2199-12-31") throw Error("Проверьте срок кредита");
    return { date, amount: Math.min(monthly, debt - i * monthly) };
  });
}

export const editablePayments = (rows: Payment[]) =>
  rows.map((p) => ({ date: p.date, amount: input(p.amount) }));

export function loanDraft(b: Report["book"], today: string): Draft {
  const template = b.schedules.items.find((i) => i.id === "loan");
  const first = b.loan_payments[0];
  const day = Number(template?.date?.slice(8));
  const month = today.slice(0, 7);
  const next = day
    ? due(shift(month, due(month, day) < today ? 1 : 0), day)
    : "";
  return {
    loanMode:
      !b.loan_monthly && (first || b.loan_end || b.last_payment)
        ? "manual"
        : "auto",
    debt: input(b.debt),
    raised: !!b.raised,
    loanMonthly: input(
      b.loan_monthly || first?.amount || template?.amount || null,
    ),
    loanDate: first?.date || next,
    loanRate: input(b.loan_rate_bps),
    loan_end: b.loan_end,
    last_payment: input(b.last_payment),
    payments: b.loan_monthly ? [] : editablePayments(b.loan_payments),
  };
}

export function loanData(f: Draft) {
  const auto = f.loanMode === "auto";
  const debt = f.debt ? cents(f.debt) : null;
  const monthly = auto ? cents(f.loanMonthly) : 0;
  const rate = f.loanRate ? cents(f.loanRate) : null;
  if (rate != null && (rate < 0 || rate > 100000))
    throw Error("Проверьте годовую ставку");
  if (debt != null && debt < 0) throw Error("Проверьте остаток долга");
  const payments = auto
    ? installments(debt ?? 0, monthly, f.loanDate ?? "")
    : (f.payments ?? []).map((p) => ({
        date: p.date,
        amount: cents(p.amount),
      }));
  if (
    payments.length > 1200 ||
    payments.some((p) => !validDate(p.date) || p.amount <= 0) ||
    new Set(payments.map((p) => p.date)).size !== payments.length
  )
    throw Error("Проверьте даты и суммы взносов. Даты не должны повторяться");
  const last = payments.reduce<Payment | undefined>(
    (a, p) => (!a || p.date > a.date ? p : a),
    undefined,
  );
  return {
    debt,
    loan_monthly: auto ? monthly : null,
    loan_rate_bps: rate,
    raised: !!f.raised,
    payments,
    loan_end: last ? last.date.slice(0, 7) : f.loan_end || "",
    last_payment: last
      ? last.amount
      : f.last_payment
        ? cents(f.last_payment)
        : null,
  };
}
