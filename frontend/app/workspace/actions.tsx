import { QueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { repeatTransaction } from "../expense";
import { cents } from "../money";
import type {
  Account,
  Category,
  Goal,
  Item,
  Plan,
  Report,
  Row,
} from "../schema";
import { fmt } from "../dates";
import type { BudgetState } from "./planEditor";

export function createActions(
  model: BudgetState,
  d: Report,
  query: QueryClient,
) {
  const b = d.book,
    plan = d.plan;
  const {
    hidden,
    art,
    setBank,
    go,
    setMonth,
    f,
    filter,
    pick,
    day,
    selectDay,
    m,
    today,
    rows,
    accounts,
    items,
    setScope,
    setSelecting,
    setShowFilters,
    setLimit,
    prefs,
    names,
    reaction,
    open,
    close,
    action,
    cash,
    amount,
    input,
    icon,
    row,
  } = model;
  const currentAmount = rows.find((row) => row.id === f.id)?.amount || 0;
  const transferOptions = !f.id
    ? []
    : rows.filter(
        (t) =>
          t.id !== f.id &&
          t.account !== f.account &&
          Math.abs(Date.parse(t.date) - Date.parse(f.date || "")) <=
            259200000 &&
          t.amount === -currentAmount,
      );
  const defaultDate = today?.startsWith(m) ? today : m + "-01";
  const accountOptions = Object.fromEntries(
    accounts.map((a) => [a.id, a.name]),
  );
  const card =
    accounts.find((a) => a.id === prefs?.favorite)?.id ||
    accounts.find((a) => a.id === "t")?.id ||
    accounts[0]?.id;

  const tx = (source: Partial<Row> = {}, repeat = false) => {
    const r = repeat ? repeatTransaction(source, rows) : source;
    open("Операция", {
      incoming: (r.amount ?? 0) > 0,
      kind: "expense",
      account: card,
      category: names.includes("Продукты") ? "Продукты" : names[0] || "",
      item: "",
      ...r,
      split: r.parts?.length === 2,
      first: amount(r.parts?.[0]?.amount),
      second: r.parts?.[1]?.category,
      date: r.date || defaultDate,
      itemId: r.parts?.[0]?.item || r.item || "",
      amount: r.amount ? amount(Math.abs(r.amount)) : "",
      funded: amount(r.funded),
    });
  };

  const event = (r: Partial<Item> = {}) =>
    open("Планирование", {
      kind: "event",
      category: "Топливо",
      date: defaultDate,
      status: "open",
      ...r,
      amount: amount(r.estimate ?? r.amount),
      cover: amount(r.cover || 0),
      funded: amount(r.funded),
      calc: !!r.trip,
      ...Object.fromEntries(
        ["km100", "liters100", "price", "extra"].map((k) => [
          k,
          amount(Number(r.trip?.[k] ?? 0)),
        ]),
      ),
      both: r.trip?.both,
    });

  const season = Math.floor((+today.slice(5, 7) % 12) / 3),
    time =
      d.hour < 6 || d.hour >= 22 ? 3 : d.hour < 10 ? 0 : d.hour < 18 ? 1 : 2;

  const src = (k: number, s = season, t = time) =>
    "/" + (art ? "m" + k : "c" + k + s + t) + ".webp";

  const mood = hidden || d.stale ? 0 : (reaction ?? d.mood);

  const gallery = () => open("Реакции маскота", { season, time });

  const nav = (i: number) => {
    go(i);
    setSelecting(false);
    setShowFilters(false);
    setBank("");
    setScope("all");
    setLimit(100);
    filter("");
    selectDay("");
    pick([]);
    window.scrollTo(0, 0);
  };

  const listing = (s: string) => {
    nav(1);
    setScope("all");
    filter(s);
  };

  const openImport = () =>
    open("Выписка", {
      account: card,
      ...b.profiles?.[card + ":Основной"],
    });

  const importStatus = [
    b.partial && "Только основная карта",
    d.last_import
      ? "Импорт " +
        fmt(d.last_import.slice(0, 10), { day: "numeric", month: "short" })
      : "Выписка не загружена",
  ]
    .filter(Boolean)
    .join(" · ");

  const calc = () => open("Как посчитано");

  const category = (c: Category) =>
    row(
      c.name,
      icon(c.name),
      c.name,
      (c.over ? "Превышение на " + cash(c.over) : "Осталось " + cash(c.left)) +
        " из " +
        cash(c.limit),
      c.spent,
      () => listing(c.name),
      c.used / (c.limit || 1),
      c.over > 0,
    );

  const goal = (g: Partial<Goal> = {}) =>
    open("Цель", {
      ...g,
      amount: amount(g.amount),
      allocated: amount(g.allocated),
    });

  const editPlan = (p: Plan, s: string) =>
    open(s, {
      ...Object.fromEntries(
        p.items.flatMap((i) => [
          [i.id, amount(i.amount)],
          ["date" + i.id, i.date],
        ]),
      ),
      ...Object.fromEntries(
        Object.keys(p.limits).map((k) => [k, amount(p.limits[k])]),
      ),
      target: amount(p.target),
      save_date: p.save_date,
    });

  const visit = (id: string, date: string) => {
    const target = date.slice(0, 7);
    const local = items.find((i) => i.id === id);
    if (target === m && local) return event(local);
    close();
    setMonth(target === today.slice(0, 7) ? "" : target);
    nav(2);
    selectDay(date);
  };

  const review = (t: Row) =>
    t.kind === "unknown" ||
    (t.kind === "expense" && t.category === "Без категории");

  const logout = (all = false) =>
    action(async () => {
      await api("auth/" + (all ? "revoke-all" : "logout"), {});
      query.removeQueries({ type: "inactive" });
      location.replace("/");
    });

  const accountEdit = (a: Account) =>
    open("Счёт", {
      ...a,
      opening: amount(a.opening),
      bank_balance: amount(a.bank_balance),
    });

  const reconcileData = (included = f.included) => ({
    date: f.date,
    reserve: cents(f.reserve),
    accounts: accounts
      .filter((a) => !!f["sum." + a.id])
      .map((a) => ({
        id: a.id,
        amount: cents(input(f, "sum." + a.id)),
        included: included?.[a.id] ?? {},
      })),
  });

  const routeLine = () => ({
    name: "",
    category: "Топливо",
    amount: "",
    cover: "",
    date: day || defaultDate,
  });

  const routeData = () => ({
    lines: (f.lines ?? []).map((l) => ({
      ...l,
      status: "open",
      cover: cents(l.cover),
      amount: cents(l.amount),
    })),
  });

  return {
    d,
    b,
    plan,
    transferOptions,
    defaultDate,
    accountOptions,
    card,
    tx,
    event,
    src,
    mood,
    gallery,
    nav,
    listing,
    openImport,
    importStatus,
    calc,
    category,
    goal,
    editPlan,
    visit,
    review,
    logout,
    accountEdit,
    reconcileData,
    routeLine,
    routeData,
  };
}

export type Actions = ReturnType<typeof createActions>;
