export function cents(s = "") {
  const match = String(s || "0")
    .trim()
    .replace(/\s/g, "")
    .match(/^(-?)(\d+)(?:[.,](\d{1,2}))?$/);
  if (!match) throw Error("Введите рубли и не более двух знаков после запятой");
  const n = Number(match[2] + (match[3] || "").padEnd(2, "0"));
  if (n > 10000000000) throw Error("Слишком большая сумма");
  return match[1] ? -n : n;
}

export function rub(n: number) {
  const s = Math.abs(n).toString().padStart(3, "0");
  return (
    (n < 0 ? "−" : "") +
    s.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, " ") +
    (s.endsWith("00") ? "" : "," + s.slice(-2)) +
    " ₽"
  );
}

export function loanReserve(goals: { name: string; balance: number }[]) {
  return goals.reduce(
    (total, goal) =>
      goal.name.trim().toLowerCase() === "на кредит"
        ? total + goal.balance
        : total,
    0,
  );
}
