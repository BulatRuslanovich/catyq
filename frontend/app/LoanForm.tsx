import { X } from "lucide-react";
import type { Controls, Fields } from "./controls";
import { fmt } from "./dates";
import { editablePayments, loanData } from "./loan";
import { cents, rub } from "./money";
import type { Report } from "./schema";

function fullDate(date: string) {
  return fmt(date, { day: "numeric", month: "long", year: "numeric" });
}

export function LoanForm({
  fields,
  controls,
  d,
}: {
  fields: Fields;
  controls: Controls;
  d: Report;
}) {
  const { f, field, put, form, submit, toggle } = fields;
  const { line, buttons } = controls;
  const auto = f.loanMode === "auto";
  let data;
  let error;
  try {
    data = loanData(f);
  } catch (e) {
    error = (e as Error).message;
  }
  const rows = data?.payments ?? [];
  const last = rows.at(-1);
  const total = rows.reduce((sum, p) => sum + p.amount, 0);
  const saved = d.book.loan_payments.reduce((sum, p) => sum + p.amount, 0);
  const paid = d.loan_paid ?? 0;
  const monthly = data?.loan_monthly ?? 0;
  const credited = d.book.loan_payments[0]?.date === f.loanDate ? paid : 0;
  const change = (mode: string, copyCalculation = false) => {
    if (mode === f.loanMode) return;
    if (mode === "manual") {
      form({
        ...f,
        loanMode: "manual",
        payments:
          rows.length && (copyCalculation || !f.payments?.length)
            ? editablePayments(rows)
            : f.payments,
      });
    } else {
      form({
        ...f,
        loanMode: "auto",
        loanDate: f.loanDate || f.payments?.[0]?.date,
        loanMonthly: f.loanMonthly || f.payments?.[0]?.amount,
      });
    }
  };
  let simulation = "";
  if (f.loanExtra && last && monthly) {
    try {
      const extra = cents(f.loanExtra);
      const left = total - credited - extra;
      const count = Math.ceil((total - extra) / monthly);
      simulation =
        extra <= 0 || left < 0
          ? "Укажите сумму в пределах остатка"
          : left === 0
            ? "Сумма покрывает весь остаток."
            : "Останется " +
              rub(left) +
              ". Последний взнос " +
              fullDate(rows[count - 1].date) +
              " — " +
              rub(Math.min(left, total - extra - (count - 1) * monthly)) +
              ".";
    } catch {
      simulation = "Проверьте сумму";
    }
  }
  return (
    <>
      {saved > 0 && d.loan_paid != null && (
        <div className="loan-progress">
          <b>По сохранённому графику</b>
          <progress
            aria-label="Выплачено по графику"
            max={saved}
            value={paid}
          />
          <small>
            Выплачено {rub(paid)} из {rub(saved)} · Осталось {rub(saved - paid)}
          </small>
        </div>
      )}
      {buttons(
        { auto: "По сумме", manual: "Вручную" },
        f.loanMode ?? "auto",
        change,
      )}
      {auto ? (
        <>
          <div className="fields loan-fields">
            {field("debt", "Остаток с процентами ₽", "text", true)}
            {field("loanMonthly", "Ежемесячный платёж ₽", "text", true)}
          </div>
          {field("loanDate", "Первый взнос по графику", "date", true)}
          <small>
            {credited
              ? "Чтобы пересчитать оставшиеся взносы, обновите сумму и дату первого неоплаченного платежа."
              : "Начните с ближайшего неоплаченного взноса. Дальше платёж повторяется каждый месяц в то же число."}
          </small>
          {f.loanDate && f.loanMonthly && f.debt && error && (
            <p role="alert">{error}</p>
          )}
          {last && (
            <section className="loan-preview">
              <div>
                <b>До {fullDate(last.date)}</b>
                <span>Платежей · {rows.length}</span>
                <span>Последний взнос — {rub(last.amount)}</span>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Дата</th>
                    <th>Взнос</th>
                    <th>Останется</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p, i) => (
                    <tr key={p.date}>
                      <td>{p.date.split("-").reverse().join(".")}</td>
                      <td>{rub(p.amount)}</td>
                      <td>{rub(Math.max(0, total - (i + 1) * monthly))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" onClick={() => change("manual", true)}>
                Поправить по графику банка
              </button>
            </section>
          )}
        </>
      ) : (
        <>
          {field("debt", "Остаток долга ₽")}
          {!f.payments?.length && (
            <div className="fields">
              {field("loan_end", "Месяц последнего взноса", "month")}
              {field("last_payment", "Последний взнос ₽")}
            </div>
          )}
        </>
      )}
      {(!auto || !last) && (
        <details open={!auto}>
          <summary>Точный график взносов</summary>
          <small>
            Укажите все оставшиеся платежи. Они заменят взносы из шаблона
            месяца.
          </small>
          {!auto &&
            (f.payments ?? []).map((p, k: number) => (
              <div className="installment" key={k}>
                {(["date", "amount"] as const).map((x) => (
                  <label key={x}>
                    {x === "date" ? "Дата" : "Взнос ₽"}
                    <input
                      inputMode={x === "amount" ? "decimal" : undefined}
                      required
                      aria-label={x === "date" ? "Дата" : "Взнос ₽"}
                      type={x === "date" ? "date" : "text"}
                      value={p[x]}
                      onChange={(e) =>
                        put(
                          "payments",
                          (f.payments ?? []).map((r, j: number) =>
                            k === j ? { ...r, [x]: e.target.value } : r,
                          ),
                        )
                      }
                    />
                  </label>
                ))}
                <button
                  type="button"
                  aria-label={`Убрать взнос ${k + 1}`}
                  title="Убрать взнос"
                  onClick={() =>
                    put(
                      "payments",
                      (f.payments ?? []).filter((_, j: number) => k !== j),
                    )
                  }
                >
                  <X size={18} />
                </button>
              </div>
            ))}

          {line("Добавить взнос", "+", () =>
            form({
              ...f,
              loanMode: "manual",
              payments: [
                ...(f.payments ?? []),
                { date: "", amount: f.loanMonthly || "" },
              ],
            }),
          )}
          {!auto && last && line("Всего по графику", total)}
          {!auto && last && data?.debt && data.debt !== total ? (
            <small>
              Сумма графика отличается от остатка. В плане будут суммы из строк.
            </small>
          ) : null}
        </details>
      )}
      {auto && last && credited < total && (
        <details>
          <summary>Если погасить часть досрочно</summary>
          {field("loanExtra", "Разовый взнос ₽")}
          {simulation && <p>{simulation}</p>}
          <small>
            Оценка при прежнем платеже без пересчёта процентов. Сценарий не
            меняет график и не списывает деньги.
          </small>
        </details>
      )}
      <details>
        <summary>Ставка и накопления</summary>
        {field("loanRate", "Годовая ставка, %")}
        <small>
          Для справки. Проценты уже входят в остаток и повторно не начисляются.
        </small>
        {toggle("raised", "После кредита откладывать 60 000 ₽ в месяц")}
      </details>
      {submit("Подтвердить график")}
    </>
  );
}
