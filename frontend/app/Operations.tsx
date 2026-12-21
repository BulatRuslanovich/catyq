import { BannerAmount } from "./BannerAmount";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  BookOpen,
  CircleAlert,
  Repeat2,
  Search,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import { categoryIcon } from "./categoryIcon";
import type { Report, Row, Account } from "./schema";
import type { Controls } from "./controls";

const canCategorize = (t: Row) => t.kind === "expense" && !t.parts?.length;

function Category({
  row,
  flagged,
  label,
}: {
  row: Row;
  flagged: boolean;
  label: string;
}) {
  const Mark = flagged
    ? CircleAlert
    : row.kind === "income"
      ? ArrowDownLeft
      : row.kind === "transfer"
        ? ArrowLeftRight
        : row.kind === "refund"
          ? Undo2
          : categoryIcon(row.category ?? "");
  return (
    <span className={"record-category" + (flagged ? " needs-review" : "")}>
      <Mark size={16} aria-hidden />
      {flagged ? "Проверить" : row.category || label}
    </span>
  );
}

type Props = {
  d: Report;
  hidden: boolean;
  search: string;
  filter: React.Dispatch<React.SetStateAction<string>>;
  pick: React.Dispatch<React.SetStateAction<string[]>>;
  showFilters: boolean;
  setShowFilters: React.Dispatch<React.SetStateAction<boolean>>;
  selecting: boolean;
  filtered: Row[];
  setSelecting: React.Dispatch<React.SetStateAction<boolean>>;
  bank: string;
  setBank: React.Dispatch<React.SetStateAction<string>>;
  accounts: Account[];
  rows: Row[];
  review: (t: Row) => boolean;
  scope: string;
  setScope: React.Dispatch<React.SetStateAction<string>>;
  picked: string[];
  listing: (s: string) => void;
  openImport: () => void;
  limit: number;
  togglePick: (id: string) => void;
  tx: (r?: Partial<Row>, repeat?: boolean) => void;
  types: Record<string, string>;
  setLimit: React.Dispatch<React.SetStateAction<number>>;
  controls: Controls;
};

export function Operations({
  d,
  hidden,
  search,
  filter,
  pick,
  showFilters,
  setShowFilters,
  selecting,
  filtered,
  setSelecting,
  bank,
  setBank,
  accounts,
  rows,
  review,
  scope,
  setScope,
  picked,
  listing,
  openImport,
  limit,
  togglePick,
  tx,
  types,
  setLimit,
  controls,
}: Props) {
  const { cash, artwork, buttons, line, acc, primary, open, fmt } = controls;
  return (
    <>
      <div className="metrics" role="group" aria-label="За месяц">
        {(
          [
            ["Расходы", d.gross],
            ["Получено", d.received],
            ["Средний чек", d.average],
          ] as const
        ).map(([k, n]) => (
          <div key={k}>
            {k}
            <BannerAmount>{cash(n)}</BannerAmount>
          </div>
        ))}
        {artwork(2)}
      </div>
      <div className="filters">
        <label>
          <Search size={18} />
          <input
            aria-label="Поиск"
            placeholder="Поиск"
            value={hidden ? "" : search}
            onChange={(e) => {
              filter(e.target.value);
              pick([]);
            }}
          />
        </label>
        <button
          className="square"
          title="Фильтры"
          aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}
        >
          <SlidersHorizontal size={19} />
        </button>
        {(selecting || filtered.some(canCategorize)) && (
          <button
            className="outline"
            aria-pressed={selecting}
            onClick={() => {
              setSelecting(!selecting);
              pick([]);
            }}
          >
            {selecting ? "Отмена" : "Выбрать"}
          </button>
        )}
      </div>
      {showFilters && (
        <div className="filters advanced-filters">
          <select
            aria-label="Фильтр по счёту"
            value={bank}
            onChange={(e) => {
              setBank(e.target.value);
              pick([]);
            }}
          >
            <option value="">Все счета</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          {buttons(
            {
              all: "Все",
              budget: "Бюджет",
              review: "Проверить · " + rows.filter(review).length,
            },
            scope,
            (s) => {
              setScope(s);
              pick([]);
            },
          )}
        </div>
      )}
      {!showFilters &&
        (scope !== "all" || bank) &&
        line(
          [
            bank && acc(bank),
            scope === "review"
              ? "Проверить"
              : scope === "budget"
                ? "Бюджет"
                : "",
          ]
            .filter(Boolean)
            .join(" · "),
          "Сбросить",
          () => {
            setScope("all");
            setBank("");
            pick([]);
          },
        )}
      {picked.length > 0 &&
        primary("Изменить категорию · " + picked.length, () =>
          open("Категоризация"),
        )}
      {!!filtered.length && (
        <div className={selecting ? "columns selecting" : "columns"}>
          <span>Дата</span>
          <span>Операция</span>
          <span>Категория</span>
          <span>Счёт</span>
          <span>Сумма</span>
        </div>
      )}
      {!filtered.length && (
        <div className="empty">
          <BookOpen />
          <h3>
            {rows.length ? "Ничего не найдено" : "За месяц ещё нет операций"}
          </h3>
          {rows.length ? (
            <button onClick={() => listing("")}>Сбросить фильтры</button>
          ) : (
            <button className="outline" onClick={openImport}>
              Загрузить выписку
            </button>
          )}
        </div>
      )}
      {filtered
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, limit)
        .map((t) => (
          <div key={t.id} className={selecting ? "entry selecting" : "entry"}>
            {selecting && canCategorize(t) && (
              <input
                type="checkbox"
                aria-label={"Выбрать " + t.name}
                checked={picked.includes(t.id)}
                onChange={() => togglePick(t.id)}
              />
            )}
            <button
              className="record"
              disabled={selecting && !canCategorize(t)}
              onClick={() => (selecting ? togglePick(t.id) : tx(t))}
            >
              <span>{fmt(t.date, { day: "2-digit", month: "short" })}</span>
              <strong className={review(t) ? "needs-review" : ""}>
                {t.name || types[t.kind]}
              </strong>
              <Category row={t} flagged={review(t)} label={types[t.kind]} />
              <span>{acc(t.account)}</span>
              <b className={!hidden && t.amount > 0 ? "incoming" : ""}>
                {t.amount > 0 && !hidden ? "+" : ""}
                {cash(t.amount)}
              </b>
            </button>
            {!selecting && (
              <button
                title="Повторить"
                aria-label={"Повторить · " + (t.name || types[t.kind])}
                onClick={() => tx(t, true)}
              >
                <Repeat2 />
              </button>
            )}
          </div>
        ))}
      {filtered.length > limit &&
        line("Показано " + limit + " из " + filtered.length, "Ещё 100", () =>
          setLimit(limit + 100),
        )}
    </>
  );
}
