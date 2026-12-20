import { fmt } from "../../dates";
import { rub } from "../../money";

export function reviewDate(month: string, today: string) {
  if (month > today.slice(0, 7)) return null;
  if (month === today.slice(0, 7)) return today;
  return new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
    .toISOString()
    .slice(0, 10);
}

export function BalanceStatus({
  name,
  balance,
  checked,
  difference,
  cash,
  preview = false,
}: {
  name: string;
  balance?: number | null;
  checked?: string;
  difference: number | null;
  cash: boolean;
  preview?: boolean;
}) {
  const date =
    checked &&
    fmt(checked, { day: "numeric", month: "short", year: "numeric" });
  let status = "Ещё не сверяли";
  let tone = "dim";
  if (difference == null) {
    if (preview) status = "Это первый остаток";
    else if (checked) status = "Остаток записан";
  } else if (difference === 0) {
    status = "Остатки совпадают";
    tone = "positive";
  } else {
    status = `${cash ? "Наличных" : "В банке"} на ${rub(Math.abs(difference))} ${difference < 0 ? "меньше" : "больше"}`;
    tone = difference < 0 ? "alert" : "accent";
  }
  return (
    <div className="balance-status">
      <span>
        {name}
        {!preview && (
          <small>
            {balance == null
              ? "Остаток не указан"
              : "По записям · " + rub(balance)}
          </small>
        )}
      </span>
      <span className="balance-result">
        <strong style={{ color: `var(--${tone})` }}>{status}</strong>
        {date && (
          <small>
            {difference == null ? "Первый остаток" : "Сверка"} · {date}
          </small>
        )}
      </span>
    </div>
  );
}
