import { Upload, Check } from "lucide-react";
import type { Report, Account } from "./schema";
import type { Batch, Preview, ImportRow } from "./models";
import type { Controls, Fields } from "./controls";

type Props = {
  batch: Batch | undefined;
  b: Report["book"];
  accounts: Account[];
  pdfImport: boolean;
  busy: boolean;
  show: React.Dispatch<React.SetStateAction<Preview | undefined>>;
  preview: Preview | undefined;
  fields: Fields;
  controls: Controls;
};

export function ImportForm({
  batch,
  b,
  accounts,
  pdfImport,
  busy,
  show,
  preview,
  fields,
  controls,
}: Props) {
  const { acc, line, fmt, cash, monthName } = controls;
  const { f, form, put, field, select, toggle, submit } = fields;
  const conflicts: ImportRow[] =
    batch?.rows?.filter((r) => r.candidate && !r.duplicate) ?? [];
  const sameImports = conflicts.filter((r) => r.same_import);
  const remainingMatches = sameImports.filter((r) => !f.decisions?.[r.id]);

  const matchChoice = (r: ImportRow) => (
    <label key={r.id}>
      {r.name} · {cash(r.amount)} · {fmt(r.date)} {r.time}
      {r.existing_name && r.existing_name !== r.name && (
        <small>В бюджете — {r.existing_name}</small>
      )}
      <select
        value={f.decisions?.[r.id] || ""}
        required
        onChange={(e) => (
          show(undefined),
          put("reopen", false),
          put("decisions", {
            ...f.decisions,
            [r.id]: e.target.value,
          })
        )}
      >
        <option value="">Возможный повтор</option>
        <option value="skip">Оставить существующую</option>
        <option value="new">Добавить отдельно</option>
      </select>
    </label>
  );

  return !batch ? (
    <>
      <label>
        Счёт
        <select
          value={f.account}
          onChange={(e) =>
            form({
              account: e.target.value,
              file: f.file,
              ...b.profiles[e.target.value + ":Основной"],
            })
          }
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {!pdfImport && (
        <div className="chips">
          {Object.keys(b.profiles)
            .filter((k) => k.startsWith(f.account + ":"))
            .map((k) => (
              <button
                type="button"
                key={k}
                onClick={() =>
                  form({
                    ...f,
                    ...b.profiles[k],
                    profile_name: k.slice((f.account ?? "").length + 1),
                  })
                }
              >
                {k.slice((f.account ?? "").length + 1)}
              </button>
            ))}
        </div>
      )}
      <label className="file-picker">
        Выписка или справка Т-Банка (PDF), CSV, XLSX
        <span>
          <Upload size={19} />
          {f.file?.name || "Выбрать файл"}
        </span>
        <input
          required
          type="file"
          accept=".csv,.xlsx,.pdf"
          onChange={(e) => put("file", e.target.files?.[0])}
        />
      </label>
      <small>Итоги в PDF Т-Банка сверим автоматически.</small>
      {!pdfImport && (
        <details>
          <summary>Настройки CSV и XLSX</summary>
          <div className="pair">
            {field("total_in", "Поступления ₽")}
            {field("total_out", "Списания ₽")}
          </div>
          <h3>Сопоставление колонок</h3>
          <div className="fields">
            {field(
              "profile_name",
              "Сохранить профиль под именем",
              "text",
              false,
              "Основной",
            )}
            {select("encoding", "Кодировка", {
              "": "UTF-8",
              "1251": "Windows-1251",
            })}
            {field("separator", "Разделитель")}
            {field("sheet", "Лист с нуля", "number")}
            {field("header", "Строка заголовков с нуля", "number")}
            {Object.entries({
              date: "Дата",
              amount: "Сумма",
              description: "Описание",
              debit: "Расход",
              credit: "Приход",
              currency: "Валюта",
              external: "ID",
              time: "Время",
              posted: "Дата проводки",
            }).map(([k, v]) => field(k, v))}
          </div>
          {toggle("invert", "Обратный знак списания")}
        </details>
      )}
      {submit(busy ? "Обрабатываю…" : "Проверить")}
    </>
  ) : (
    <>
      {batch.applied ? (
        <p>Файл уже применён</p>
      ) : (
        !batch.verified && (
          <p>Итоги не сверены. Проверьте суммы перед применением.</p>
        )
      )}
      {batch.period && (
        <h3>
          {batch.period
            .map((day: string) => day.split("-").reverse().join("."))
            .join(" — ")}{" "}
          · {acc(batch.account)}
        </h3>
      )}
      {batch.verified && (
        <p className="verified">
          <Check size={18} /> Контрольные суммы совпали
        </p>
      )}
      <div className="pair">
        {line("Строк", String(batch.rows.length))}
        {line(
          "Новых",
          String(batch.rows.filter((r) => !r.duplicate && !r.candidate).length),
        )}
      </div>
      {line("Зачисления по выписке", batch.income)}
      {line("Списания по выписке", batch.out)}
      {line("Повторы", String(batch.rows.filter((r) => r.duplicate).length))}
      {conflicts.length > 0 &&
        line("Возможные повторы", String(conflicts.length))}
      {remainingMatches.length > 1 && (
        <button
          type="button"
          className="outline"
          onClick={() => {
            show(undefined);
            put("reopen", false);
            put("decisions", {
              ...f.decisions,
              ...Object.fromEntries(
                remainingMatches.map((r) => [r.id, "skip"]),
              ),
            });
          }}
        >
          Оставить ранее загруженные · {remainingMatches.length}
        </button>
      )}
      {!batch.applied &&
        accounts.some(
          (a) =>
            a.id === batch.account &&
            a.checked &&
            batch.rows.some((r) => !r.duplicate && r.date === a.checked),
        ) && (
          <p>
            Оставьте галочки у операций, которые уже вошли в остаток при сверке.
            Если покупка или перевод были позже, снимите галочку.
          </p>
        )}
      {!batch.applied &&
        batch.rows
          .filter(
            (r) =>
              !r.duplicate &&
              accounts.some(
                (a) => a.id === batch.account && a.checked === r.date,
              ),
          )
          .map((r) => (
            <label key={r.id} className="check">
              <input
                type="checkbox"
                checked={!f.after?.[r.id]}
                onChange={(e) => {
                  show(undefined);
                  put("reopen", false);
                  put("after", { ...f.after, [r.id]: !e.target.checked });
                }}
              />
              {r.name} · {cash(r.amount)} уже входит в остаток
            </label>
          ))}
      {conflicts.filter((r) => !r.same_import).map(matchChoice)}
      {sameImports.length > 1 && !remainingMatches.length ? (
        <details>
          <summary>
            Совпадения из прошлых загрузок · {sameImports.length}
          </summary>
          {sameImports.map(matchChoice)}
        </details>
      ) : (
        sameImports.map(matchChoice)
      )}
      <details>
        <summary>Строки документа</summary>
        <div className="statement">
          {batch.rows.slice(0, f.take || 100).map((r) => (
            <div key={r.id}>
              <small>
                {r.page ? "стр. " + r.page : "№ " + r.line} · {fmt(r.date)}{" "}
                {r.time}
              </small>
              <span>
                {r.name}
                <small>{r.duplicate ? "Повтор" : r.category}</small>
              </span>
              <b>{cash(r.amount)}</b>
            </div>
          ))}
        </div>
        {(f.take || 100) < batch.rows.length &&
          line("Ещё 100", "", () => put("take", (f.take || 100) + 100))}
      </details>
      {!batch.applied && batch.rows.some((r) => r.sources?.length) && (
        <div className="basics">
          <h3>Откуда пришли деньги на карту?</h3>
          <p>
            Для своих пополнений выберите «С накопительного». Catyq учтёт
            перевод на обоих счетах. Общая сумма и резерв останутся прежними.
          </p>
          <small>
            Зарплату свяжите с планом, если он предложен. Остальные зачисления
            можно разобрать после загрузки. Покупки уже попадут в расходы.
          </small>
        </div>
      )}
      {!batch.applied &&
        batch.rows
          .filter((r) => r.matches || r.transfers || r.sources?.length)
          .map((r) => (
            <label key={r.id}>
              {r.name} · {cash(r.amount)} · {fmt(r.date)}
              <select
                value={f.links?.[r.id] || ""}
                onChange={(e) => {
                  show(undefined);
                  put("reopen", false);
                  put("links", {
                    ...f.links,
                    [r.id]: e.target.value,
                  });
                }}
              >
                <option value="">
                  {r.sources?.length ? "Разобрать позже" : "Не связывать"}
                </option>
                {r.sources?.map((id) => (
                  <option key={id} value={"saving:" + id}>
                    С накопительного · {acc(id)}
                  </option>
                ))}
                {r.matches?.map((t) => (
                  <option key={t.id} value={t.id}>
                    План · {t.name}
                  </option>
                ))}
                {r.transfers?.map((t) => (
                  <option key={t.id} value={t.id}>
                    Перевод · {acc(t.account)} · {t.name} · {fmt(t.date)}
                  </option>
                ))}
              </select>
            </label>
          ))}
      {!batch.applied && !!batch.closed?.length && (
        <>
          <p>
            Затронуты закрытые месяцы · {batch.closed.map(monthName).join(", ")}
          </p>
          {preview?.changes
            ?.filter((r) => "month" in r)
            .map((r) => (
              <div key={r.month}>
                <b>
                  {monthName(r.month)} · +{r.count}
                </b>
                {line("Расходы", cash(r.before) + " → " + cash(r.after))}
                {line("Сверх плана", cash(r.old_free) + " → " + cash(r.free))}
              </div>
            ))}
          {preview &&
            toggle("reopen", "Открыть затронутые месяцы и применить выписку")}
        </>
      )}
      {!batch.applied &&
        submit(
          batch.closed?.length && !preview
            ? "Проверить изменения"
            : "Применить",
        )}
    </>
  );
}
