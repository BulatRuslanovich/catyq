import {
  ChartColumn,
  CreditCard,
  PiggyBank,
  Settings,
  SlidersHorizontal,
  Wallet,
  FileDown,
} from "lucide-react";
import type { Report, Plan, Account } from "./schema";
import { historyTitle } from "./BalanceHistory";
import type { Controls } from "./controls";

export const undoTitle = "Отменить последнее действие";

export function UndoDetails({
  info,
  controls,
}: {
  info: NonNullable<Report["undo"]>;
  controls: Controls;
}) {
  const { cash, fmt, monthName } = controls;
  const operation = info.operation;
  return (
    <div className="basics">
      <small>{new Date(info.created).toLocaleString("ru")}</small>
      <h3>{info.description}</h3>
      {info.month && <p>{monthName(info.month)}</p>}
      {operation ? (
        <p>
          {operation.name || "Операция"} ·{" "}
          {fmt(operation.date, { dateStyle: "long" })} ·{" "}
          {cash(operation.amount)}
        </p>
      ) : (
        info.transactions > 0 && <p>Затронуто операций — {info.transactions}</p>
      )}
      {!!info.amounts.length && (
        <>
          <h3>Суммы на момент изменения</h3>
          {info.amounts.map(({ label, from, to }, index) => (
            <div className="history" key={index}>
              <small>{label}</small>
              <b>
                {cash(from)} → {cash(to)}
              </b>
            </div>
          ))}
        </>
      )}
      <p>Изменения затронут все устройства. Отменить можно только один шаг.</p>
    </div>
  );
}

type Props = {
  styleSwitch: React.ReactNode;
  theme: string;
  paint: (v: string) => void;
  motion: string;
  move: (v: string) => void;
  gallery: () => void;
  editPlan: (p: Plan, title: string) => void;
  b: Report["book"];
  prefs: Report["book"]["preferences"] | undefined;
  d: Report;
  accounts: Account[];
  today: string;
  logout: (all?: boolean) => Promise<void>;
  controls: Controls;
};

export function More({
  styleSwitch,
  theme,
  paint,
  motion,
  move,
  gallery,
  editPlan,
  b,
  prefs,
  d,
  accounts,
  today,
  logout,
  controls,
}: Props) {
  const { artwork, buttons, line, row, open, fmt, cash, amount } = controls;
  return (
    <div className="grid settings">
      <section>
        <div className="cover slim">
          <h2>Настройки</h2>
          {artwork(3)}
        </div>
        <details className="appearance-panel">
          <summary>Внешний вид</summary>
          <h3>Стиль приложения</h3>
          {styleSwitch}
          <h3>Тема</h3>
          {buttons({ light: "Светлая", dark: "Тёмная" }, theme, paint)}
          <h3>Маскот</h3>
          {buttons(
            {
              animate: "С движением",
              static: "Статично",
              hide: "Скрыть",
            },
            motion,
            move,
          )}
          {line("Галерея реакций", "", gallery)}
        </details>
        <h2>Бюджет</h2>
        {row("r", ChartColumn, "Отчёты", "", "", () => open("Отчёты"))}
        {row("s", Settings, "Шаблон месяца", "", "", () =>
          editPlan(b.schedules, "Шаблон месяца"),
        )}
        {row("c", SlidersHorizontal, "Правила", "", b.rules.length + "", () =>
          open("Правила"),
        )}
        {line("Категории и уведомления", "", () =>
          open("Настройки бюджета", {
            ...prefs,
            freshness: d.freshness,
          }),
        )}
        {line("Сверка месяца", "", () => open("Сверка месяца"))}
        <h2>История</h2>
        {line(
          undoTitle,
          d.undo ? "" : "Нет изменений",
          d.undo
            ? () => open(undoTitle, { undoVersion: d.version })
            : undefined,
        )}
        {line(historyTitle, "", () => open(historyTitle))}
        {line("Журнал изменений", "", () => open("Журнал изменений"))}
      </section>
      <section>
        <h2>Счета и резерв</h2>
        <p>
          Резерв защищает часть общего остатка. Переводы между счетами его не
          меняют.
        </p>
        {line("Сверить счета и резерв", cash(d.reserve), () =>
          open("Сверка счетов", {
            date: today,
            reserve: amount(d.book.reserve),
          }),
        )}
        {accounts.map((a) =>
          row(
            a.id,
            a.kind === "card"
              ? CreditCard
              : a.kind === "saving"
                ? PiggyBank
                : Wallet,
            a.name,
            a.checked ? "Сверка · " + fmt(a.checked) : "Нет сверки",
            cash(controls.balance(a.id)),
            () =>
              open("Счёт", {
                ...a,
                opening: amount(a.opening),
                bank_balance: amount(a.bank_balance),
              }),
          ),
        )}
        {line("Добавить счёт", "", () =>
          open("Счёт", { kind: "cash", date: today }),
        )}
        <h2>Данные</h2>
        {line("История импорта", "", () => open("История импорта"))}
        <div className="pair">
          {["csv", "json"].map((x) => (
            <a
              key={x}
              href={"/api/v1/export?format=" + x}
              download={"catyq." + x}
            >
              <FileDown />
              {x.toUpperCase()}
            </a>
          ))}
        </div>
        <h2>Сеансы</h2>
        {line("Выйти", "", () => logout())}
        {line("Выйти на всех устройствах", "", () => logout(true))}
      </section>
    </div>
  );
}
