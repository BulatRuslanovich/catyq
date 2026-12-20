import { MessageCircle } from "lucide-react";
import type { Controls } from "./controls";
import type { Report } from "./schema";

export function MascotStatus({
  d,
  status,
  hidden,
  controls: { cash, fmt },
}: {
  d: Report;
  status: string;
  hidden: boolean;
  controls: Pick<Controls, "cash" | "fmt">;
}) {
  if (hidden || d.stale || d.plan.closed || !status) return null;
  const card = d.card_hint;
  const accounts = d.book.accounts;
  const loan = d.loan_hint;
  const hint = d.category_hint;
  const pace = d.payday_hint;
  return (
    <div className="mascot-status" role="status" aria-label="Статус маскота">
      <MessageCircle size={17} aria-hidden />
      <strong>{status}</strong>
      {card && (
        <span>
          {accounts.filter((a) => a.kind !== "saving" && a.kind !== "cash")
            .length > 1
            ? "На картах"
            : "На карте"}{" "}
          {cash(card.card)}.{" "}
          {accounts.filter((a) => a.kind === "saving").length > 1
            ? "С накопительных счетов"
            : "С накопительного"}{" "}
          можно перевести до {cash(card.available)}, сохранив резерв.
        </span>
      )}
      {pace && (
        <>
          <span>
            При таком темпе к зарплате{" "}
            {pace.remaining < 0
              ? "не хватит " + cash(-pace.remaining)
              : pace.remaining === 0
                ? "свободных денег не останется"
                : "останется " + cash(pace.remaining)}
          </span>
          <small>
            В среднем за {pace.days} дней — {cash(pace.average)} в день. Остаток
            без резерва.
          </small>
        </>
      )}
      {loan &&
        (loan.percent == null ? (
          <>
            <span>На досрочный взнос отложено {cash(loan.saved)}</span>
            <small>Укажите сумму взноса в «Цели → На кредит».</small>
          </>
        ) : (
          <>
            <span>
              На досрочный взнос собрано {loan.percent}%
              {loan.percent === 100 && " — цель достигнута"}
            </span>
            <progress
              aria-label="Накоплено на досрочный взнос"
              max={100}
              value={loan.percent}
            />
            <small>
              {loan.saved < loan.target
                ? `${cash(loan.saved)} из ${cash(loan.target)} · Осталось ${cash(loan.target - loan.saved)}`
                : `Накоплено ${cash(loan.saved)} при цели ${cash(loan.target)}`}
            </small>
          </>
        ))}
      {hint && (
        <>
          <span>
            «{hint.category}» — на {Math.abs(hint.percent)}%{" "}
            {hint.percent > 0 ? "больше" : "меньше"} обычного
          </span>
          <small>
            {hint.days > 1 && "1–"}
            {fmt(d.month + "-" + String(hint.days).padStart(2, "0"))} ·{" "}
            {cash(hint.amount)}. Среднее за те же дни ({hint.months} мес.) —{" "}
            {cash(hint.average)}.
          </small>
        </>
      )}
    </div>
  );
}
