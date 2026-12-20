import { Search, SlidersHorizontal, BookOpen, Repeat2 } from "lucide-react";
import type { Report, Row, Account } from "./schema";
import type { Controls } from "./controls";

const canCategorize = (t: Row) => t.kind === "expense" && !t.parts?.length;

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
      <div className="metrics">
        {(
          [
            ["Расходы", d.gross],
            ["Получено", d.received],
            ["Средний чек", d.average],
          ] as const
        ).map(([k, n]) => (
          <div key={k}>
            {k}
            <em>{cash(n)}</em>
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
              <strong>{t.name || types[t.kind]}</strong>
              <span>
                {review(t) ? "Проверить" : t.category || types[t.kind]}
              </span>
              <span>{acc(t.account)}</span>
              <b>
                {t.amount > 0 && !hidden ? "+" : ""}
                {cash(t.amount)}
              </b>
            </button>
            {!selecting && (
              <button title="Повторить" onClick={() => tx(t, true)}>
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
