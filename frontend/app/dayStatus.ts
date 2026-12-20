import { rub } from "./money";
import type { Report } from "./schema";

type Budget = NonNullable<Report["day_budget"]>;
type DayStatus = {
  state: "risk" | "within" | "adjusted";
  label: string;
  gap?: NonNullable<Report["shortage"]>;
  tomorrow?: string;
};

export function dayStatus(q: Budget, shortage: Report["shortage"]): DayStatus {
  // The monthly forecast can extend past payday. A risk at the uncapped
  // guide alone does not mean that scheduled bills are underfunded.
  const gap =
    shortage && shortage.date <= q.end
      ? shortage
      : q.balance < 0
        ? q.risk
        : null;
  if (gap) return { state: "risk", label: "Риск нехватки денег", gap };
  if (q.over <= 0) return { state: "within", label: "В пределах бюджета" };
  if (q.tomorrow == null)
    return { state: "adjusted", label: "Дневной лимит исчерпан" };

  const delta = q.tomorrow - q.limit;
  const change =
    delta === 0 ? "без изменений" : (delta > 0 ? "+" : "") + rub(delta);
  return {
    state: "adjusted",
    label: "Лимит перераспределён",
    tomorrow: `Лимит на завтра — ${rub(q.tomorrow)} (${change})`,
  };
}
