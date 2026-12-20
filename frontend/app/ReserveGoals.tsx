import { X } from "lucide-react";
import type { Controls, Fields } from "./controls";
import { cents } from "./money";
import type { Report } from "./schema";

export function ReserveGoals({
  d,
  fields,
  controls,
}: {
  d: Report;
  fields: Fields;
  controls: Controls;
}) {
  const { f, put } = fields;
  const { amount, cash } = controls;
  const goals =
    f.reserveGoals ??
    d.goals.map((g) => ({
      id: g.id,
      name: g.name,
      balance: amount(g.balance),
    }));

  const add = (name: string) =>
    put("reserveGoals", [...goals, { id: "", name, balance: "" }]);

  function edit(i: number, key: "name" | "balance", value: string) {
    put(
      "reserveGoals",
      goals.map((g, index) => (i === index ? { ...g, [key]: value } : g)),
    );
  }

  let remaining;
  try {
    remaining =
      cents(f.reserve) - goals.reduce((n, g) => n + cents(g.balance), 0);
  } catch {
    // Let the user finish typing a decimal amount.
  }
  return (
    <div className="reserve-goals">
      <h3>На что отложены деньги?</h3>
      <small>
        Можно оставить всю сумму без назначения или разделить её между целями.
        Они уже входят в резерв.
      </small>
      {goals.map((g, i) => (
        <div className="reserve-part" key={g.id || i}>
          {g.id ? (
            <strong>{g.name}</strong>
          ) : (
            <input
              required
              aria-label="Название цели"
              maxLength={80}
              placeholder="Например, отпуск"
              value={g.name}
              onChange={(e) => edit(i, "name", e.target.value)}
            />
          )}
          <input
            aria-label={(g.name || "На цель") + " ₽"}
            inputMode="decimal"
            placeholder="0 ₽"
            required
            value={g.balance}
            onChange={(e) => edit(i, "balance", e.target.value)}
          />
          {!g.id && (
            <button
              type="button"
              aria-label={"Убрать " + (g.name || "цель")}
              onClick={() =>
                put(
                  "reserveGoals",
                  goals.filter((_, index) => index !== i),
                )
              }
            >
              <X size={17} />
            </button>
          )}
        </div>
      ))}
      <div className="chips">
        {["Финансовая подушка", "На кредит"]
          .filter((name) => !goals.some((g) => g.name === name))
          .map((name) => (
            <button type="button" key={name} onClick={() => add(name)}>
              {name}
            </button>
          ))}
        <button type="button" onClick={() => add("")}>
          + Своя цель
        </button>
      </div>
      {remaining != null && (
        <p role="status">
          {remaining < 0 ? "Сверх резерва" : "Без назначения"}{" "}
          <b>{cash(Math.abs(remaining))}</b>
        </p>
      )}
    </div>
  );
}
