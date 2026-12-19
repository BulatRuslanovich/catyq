"use client";
import {
  Bell,
  ChevronDown,
  PiggyBank,
  BookOpen,
  Route,
  Search,
  Banknote,
} from "lucide-react";
import React, { useEffect, useState, useRef } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  House,
  ArrowRightLeft,
  CalendarDays,
  Target,
  Ellipsis,
  Eye,
  EyeOff,
  Plus,
  Moon,
  Sun,
  Upload,
  ChevronRight,
  ChevronLeft,
  Car,
  Wifi,
  Building2,
  ShoppingBasket,
  Fuel,
  CircleParking,
  Wallet,
  Check,
  X,
  ShieldCheck,
  ArrowDownLeft,
  Settings,
  ChartColumn,
  FileDown,
  LogOut,
  SlidersHorizontal,
  Repeat2,
} from "lucide-react";
import { z } from "zod";
import { rub, cents } from "./money";
type Obj = Record<string, any>;
const titles = ["Сегодня", "Операции", "План", "Цели", "Ещё"],
  icons = [House, ArrowRightLeft, CalendarDays, Target, Ellipsis];
const moods = [
  "Всё по плану",
  "Экономия за неделю",
  "Зарплата пришла",
  "Близко к лимиту",
  "Перерасход",
  "Цель достигнута",
  "Сладких снов",
];
const types: Obj = {
  expense: "Расход",
  income: "Доход",
  transfer: "Перевод",
  refund: "Возврат",
  unknown: "На проверке",
};
const query = new QueryClient();
const uid = () => crypto.randomUUID();
const fmt = (
  s: string,
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" },
) => (s ? new Date(s + "T12:00").toLocaleDateString("ru", opts) : "Без даты");
const monthName = (s: string) =>
  fmt(s + "-01", { month: "long", year: "numeric" }).replace(" г.", "");
const shift = (m: string, k: number) =>
  new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + k, 1))
    .toISOString()
    .slice(0, 7);
const schema = z
  .object({
    version: z.number(),
    month: z.string(),
    today: z.string(),
    book: z.record(z.string(), z.any()),
  })
  .passthrough();
async function api(
  path: string,
  body?: any,
  method = body ? "POST" : "GET",
  key = "",
) {
  const r = await fetch("/api/v1/" + path, {
    method,
    cache: "no-store",
    headers: { "X-Catyq": "1", ...(key ? { "Idempotency-Key": key } : {}) },
    body: body instanceof File ? body : JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok)
    throw Object.assign(Error(j.message || "Ошибка запроса"), {
      status: r.status,
    });
  return j;
}
function useSetting(name: string, initial: string) {
  const [s, set] = useState(initial);
  useEffect(
    () => set(localStorage.getItem("catyq-" + name) || initial),
    [name],
  );
  return [
    s,
    (v: string) => {
      set(v);
      localStorage.setItem("catyq-" + name, v);
    },
  ] as const;
}
export default function Page() {
  return (
    <QueryClientProvider client={query}>
      <App />
    </QueryClientProvider>
  );
}
function App() {
  const [bank, setBank] = useState(""),
    [range, setRange] = useState("6"),
    [phase, setPhase] = useState(0);
  const [tab, go] = useState(0),
    [month, setMonth] = useState(""),
    [modal, set] = useState(""),
    [f, form] = useState<Obj>({}),
    [error, err] = useState(""),
    [busy, wait] = useState(false),
    [search, filter] = useState(""),
    [preview, show] = useState<Obj>(),
    [compare, setCompare] = useState(""),
    [picked, pick] = useState<string[]>([]),
    [day, setDay] = useState(""),
    [weekAnchor, setWeekAnchor] = useState(""),
    [batch, setBatch] = useState<Obj>();
  const selectDay = (date: string) => {
    setDay(date);
    setWeekAnchor(date);
  };
  const [style, change] = useSetting("style", "manga"),
    [theme, paint] = useSetting("theme", "light"),
    [privacy, hide] = useSetting("private", "off"),
    [motion, move] = useSetting("motion", "animate"),
    [drawing, draw] = useSetting("drawing", "auto");
  const dark = theme === "dark",
    manga = style === "manga",
    hidden = privacy === "on",
    art = drawing === "auto" ? manga : drawing === "manga";
  const dialog = useRef<HTMLDialogElement>(null),
    key = useRef(""),
    revision = useRef(0);
  const dash = useQuery({
    queryKey: ["dashboard", month],
    queryFn: async () =>
      schema.parse(await api("dashboard" + (month ? "?month=" + month : ""))),
    retry: false,
    refetchInterval: (q) => (q.state.error ? false : 60000),
  });
  const d: Obj = dash.data || {},
    b = d.book || {},
    m = d.month,
    today = d.server_date || d.today,
    plan = d.plan,
    rows: Obj[] = d.rows || [],
    accounts: Obj[] = b.accounts || [],
    items: Obj[] = d.items || [],
    cats: Obj[] = d.categories || [];
  const [scope, setScope] = useState("all");
  const [selecting, setSelecting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const togglePick = (id: string) =>
    pick((old) =>
      old.includes(id) ? old.filter((x) => x !== id) : [...old, id],
    );
  const [limit, setLimit] = useState(100);
  const [manualCategory, setManualCategory] = useState(false);
  const pdfImport = modal === "Выписка" && /\.pdf$/i.test(f.file?.name || "");
  const recent = React.useMemo(
    () =>
      rows
        .filter((t) => t.kind === "expense")
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((t) => t.category),
    [rows],
  );
  const cutoff = today?.startsWith(m) ? today.slice(8) : "";
  const other = useQuery({
    queryKey: ["compare", compare, cutoff],
    queryFn: () => api("reports?month=" + compare + "&days=" + cutoff),
    enabled: !!compare && modal === "Отчёты",
  });
  const put = (k: string, v: any) => form((old) => ({ ...old, [k]: v }));
  const cash = (v: number | null) =>
    hidden ? "••••" : v == null ? "Неизвестно" : rub(v);
  const amount = (n: number | null) =>
    n == null ? "" : String(n / 100).replace(".", ",");
  const acc = (id: string) =>
    accounts.find((a) => a.id === id)?.name || "Без счёта";
  const prefs = b.preferences || {},
    names: string[] = (d.category_names || []).filter(
      (k: string) => !prefs.archived?.includes(k),
    );
  const journal = useQuery({
    queryKey: ["history", d.version, f.offset],
    queryFn: () => api("history?offset=" + (f.offset || 0)),
    enabled: modal === "Журнал изменений" && !hidden,
  });
  const open = (s: string, data: Obj = {}) => {
    revision.current = d.version;
    key.current = uid();
    err("");
    form(data);
    show(undefined);
    set(s);
    setManualCategory(false);
    if (s === "Отчёты") setCompare(shift(m, -1));
    dialog.current?.scrollTo(0, 0);
  };
  const close = () => {
    key.current = "";
    set("");
    err("");
    setBatch(undefined);
    form({});
  };
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    if (batch) dialog.current?.scrollTo(0, 0);
  }, [batch]);
  useEffect(() => {
    const refresh = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", refresh);
    return () => window.removeEventListener("pageshow", refresh);
  }, []);
  useEffect(() => {
    if ((dash.error as any)?.status === 401) {
      query.removeQueries({ type: "inactive" });
      set("");
      form({});
      setBatch(undefined);
    }
  }, [dash.error]);
  const setStyle = (s: string) => {
    change(s);
    draw("auto");
  };
  const action = async (fn: () => Promise<any>) => {
    if (busy) return;
    wait(true);
    err("");
    try {
      await fn();
    } catch (e: any) {
      err(e.message);
      if (e.status === 401 && d.version != null) location.reload();
      if (e.status === 409) await dash.refetch();
    } finally {
      wait(false);
    }
  };
  const write = async (path: string, data: Obj = {}, method = "POST") => {
    await api(
      path + "?month=" + m,
      { version: modal ? revision.current : d.version, data },
      method,
      key.current || uid(),
    );
    close();
    key.current = "";
    setSelecting(false);
    pick([]);
    await query.invalidateQueries();
    if (path === "setup") window.scrollTo(0, 0);
  };
  const field = (
    k: string,
    label: string,
    type = "text",
    required = false,
    placeholder = "",
  ) => (
    <label key={k}>
      {label}
      <input
        type={type}
        autoFocus={
          (k === "amount" && modal === "Операция") ||
          type === "password" ||
          (k === "category" && manualCategory)
        }
        list={k === "category" ? "categories" : undefined}
        placeholder={placeholder}
        required={required}
        value={f[k] ?? (d.setup && k === "start" ? m + "-01" : "")}
        inputMode={
          type === "text" && /₽|км|литр|л\/100/.test(label)
            ? "decimal"
            : undefined
        }
        onChange={(e) => put(k, e.target.value)}
      />
    </label>
  );
  const select = (k: string, label: string, options: Obj) => (
    <label>
      {label}
      <select value={f[k] ?? ""} onChange={(e) => put(k, e.target.value)}>
        {Object.entries(options).map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
  const toggle = (k: string, label: string) => (
    <label className="toggle">
      <input
        type="checkbox"
        checked={!!f[k]}
        onChange={(e) => put(k, e.target.checked)}
      />
      {label}
    </label>
  );
  const buttons = (o: Obj, v: string, fn: (x: string) => void) => (
    <div className="switch">
      {Object.entries(o).map(([k, t]) => (
        <button
          type="button"
          aria-pressed={v === k}
          key={k}
          onClick={() => fn(k)}
        >
          {t}
        </button>
      ))}
    </div>
  );
  const primary = (s: string, fn?: () => void) => (
    <button
      className="primary"
      type={fn ? "button" : "submit"}
      disabled={busy}
      onClick={fn}
    >
      {s}
    </button>
  );
  const submit = (label: string) => <footer>{primary(label)}</footer>;
  const line = (s: string, n: any, fn?: () => void) => (
    <button type="button" key={s} className="line" disabled={!fn} onClick={fn}>
      <span>{s}</span>
      <b>{typeof n === "number" || n == null ? cash(n) : n}</b>
      {fn && <ChevronRight size={16} />}
    </button>
  );
  const artwork = (index: number) =>
    motion !== "hide" &&
    manga && <img className="panel" alt="" src={"/m" + index + ".webp"} />;
  const icon = (name: string) =>
    name === "Продукты"
      ? ShoppingBasket
      : name === "Топливо"
        ? Fuel
        : name === "Парковки"
          ? CircleParking
          : name === "net"
            ? Wifi
            : name === "home"
              ? Building2
              : /кредит|loan|поезд|авто/i.test(name)
                ? Car
                : /коммун|дом/i.test(name)
                  ? Building2
                  : Wallet;
  const row = (
    id: string,
    Icon: any,
    name: string,
    sub: string,
    n: any,
    fn: () => void,
    bar?: number,
    warn = false,
  ) => (
    <button
      type="button"
      className={"row " + (warn ? "warning" : "")}
      key={id}
      onClick={fn}
    >
      <i>
        <Icon size={20} />
      </i>
      <div>
        <strong>{name}</strong>
        {sub && <small>{sub}</small>}
      </div>
      {bar != null && (
        <div className="bar">
          <span style={{ width: Math.min(100, bar * 100) + "%" }} />
        </div>
      )}
      <b>{typeof n === "number" || n == null ? cash(n) : n}</b>
      <ChevronRight size={16} />
    </button>
  );
  const currentAmount = rows.find((row) => row.id === f.id)?.amount || 0;
  const transferOptions = !f.id
    ? []
    : rows.filter(
        (t) =>
          t.id !== f.id &&
          t.account !== f.account &&
          Math.abs(Date.parse(t.date) - Date.parse(f.date)) <= 259200000 &&
          t.amount === -currentAmount,
      );
  const defaultDate = today?.startsWith(m) ? today : m + "-01";
  const accountOptions = Object.fromEntries(
    accounts.map((a) => [a.id, a.name]),
  );
  const card =
    accounts.find((a) => a.id === prefs.favorite)?.id ||
    accounts.find((a) => a.id === "t")?.id ||
    accounts[0]?.id;
  const tx = (r: Obj = {}, repeat = false) =>
    open("Операция", {
      incoming: r.amount > 0,
      kind: "expense",
      account: card,
      category: names.includes("Продукты") ? "Продукты" : names[0] || "",
      item: "",
      ...r,
      id: repeat ? "" : r.id,
      split: !repeat && r.parts?.length === 2,
      first: amount(r.parts?.[0]?.amount),
      second: r.parts?.[1]?.category,
      date: repeat ? defaultDate : r.date || defaultDate,
      itemId: repeat ? "" : r.parts?.[0]?.item || r.item || "",
      amount: r.amount ? amount(Math.abs(r.amount)) : "",
      funded: repeat ? "" : amount(r.funded),
      parts: repeat ? [] : r.parts,
      goal: repeat ? "" : r.goal,
    });
  const event = (r: Obj = {}) =>
    open("Планирование", {
      kind: "event",
      category: "Топливо",
      date: defaultDate,
      status: "open",
      ...r,
      amount: amount(r.amount),
      cover: amount(r.cover || 0),
      funded: amount(r.funded),
      calc: !!r.trip,
      ...Object.fromEntries(
        ["km100", "liters100", "price", "extra"].map((k) => [
          k,
          amount(r.trip?.[k]),
        ]),
      ),
      both: r.trip?.both,
    });
  const eventData = () => ({
    ...f,
    id: f.id || "preview",
    date: f.date || null,
    amount: cents(f.amount),
    cover: cents(f.cover),
    funded: f.goal ? cents(f.funded) : 0,
    trip: f.calc
      ? {
          km100: cents(f.km100),
          liters100: cents(f.liters100),
          price: cents(f.price),
          extra: cents(f.extra),
          both: !!f.both,
        }
      : null,
  });
  useEffect(() => {
    if (modal !== "Планирование") return;
    let active = true;
    show(undefined);
    const timer = setTimeout(async () => {
      try {
        const data: Obj = eventData();
        if (!data.name) data.name = "Событие";
        const r = await api("scenarios/preview?month=" + m, {
          version: revision.current,
          data,
        });
        if (active) {
          show(r);
          err("");
        }
      } catch (e: any) {
        if (active) err(e.message);
      }
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [modal, f, m]);
  // Touch browsers can defer :active until the finger has already lifted.
  const touching = useRef<Element | null>(null);
  const release = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.pointerType !== "touch") return;
    touching.current?.removeAttribute("data-touching");
    touching.current = null;
  };
  const shell = (children: React.ReactNode) => (
    <div
      className={[style, theme, motion, hidden ? "private" : ""].join(" ")}
      onPointerDownCapture={(e) => {
        if (!e.isPrimary || e.pointerType !== "touch") return;
        release(e);
        touching.current = (e.target as Element).closest(
          "button:enabled, a[href], summary, .file-picker, .toggle, select:enabled, input:enabled:not([type=file])",
        );
        touching.current?.setAttribute("data-touching", "");
      }}
      onPointerUpCapture={release}
      onPointerCancelCapture={release}
      onLostPointerCapture={release}
    >
      {children}
    </div>
  );
  const [reaction, reactTo] = useState<number>();
  useEffect(() => {
    if (
      tab !== 0 ||
      hidden ||
      motion === "hide" ||
      !d.plan ||
      d.setup ||
      !today?.startsWith(m) ||
      d.stale ||
      d.mood === 4 ||
      d.mood === 6 ||
      document.hidden
    )
      return;
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>;
    const load = setTimeout(
      () =>
        api("reactions/claim", {})
          .then((r) => {
            if (!cancelled && r.mood) {
              reactTo(r.mood);
              timer = setTimeout(() => reactTo(undefined), 4000);
            }
          })
          .catch(() => {}),
      150,
    );
    return () => {
      cancelled = true;
      clearTimeout(load);
      clearTimeout(timer);
      reactTo(undefined);
    };
  }, [tab, hidden, motion, m, d.version, d.mood, d.stale]);
  const fail = error && (
    <p role="alert">
      {error}
      {error.includes("изменились") && (
        <button
          type="button"
          onClick={() => {
            close();
            dash.refetch();
          }}
        >
          Обновить
        </button>
      )}
    </p>
  );
  if (!dash.data || dash.error)
    return shell(
      <main className="welcome">
        <div className="login">
          <div className="cover">
            <div className="logo">Catyq</div>
            {artwork(0)}
          </div>
          {dash.isLoading ? (
            "Загрузка…"
          ) : (dash.error as any)?.status === 401 ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action(async () => {
                  await api("auth/login", { password: f.password });
                  form({});
                  await dash.refetch();
                });
              }}
            >
              <h2>Вход</h2>
              {field("password", "Пароль владельца", "password", true)}
              {fail}
              {primary("Войти")}
            </form>
          ) : (
            <>
              {fail || "Нет подключения к серверу"}
              {primary("Повторить", () => dash.refetch())}
            </>
          )}
        </div>
      </main>,
    );
  const planFields = (p: Obj) => (
    <>
      {p.items.map((i: Obj) => (
        <div className="pair plan-entry" key={i.id}>
          {field(i.id, i.name + " ₽", "text", false, amount(i.amount))}
          {field("date" + i.id, "Дата", "date")}
        </div>
      ))}
      {p.items.some((i: Obj) => i.id === "salary") &&
        !p.items.some((i: Obj) => i.id === "advance") && (
          <details>
            <summary>Разделить зарплату</summary>
            {field("advanceAmount", "Аванс из зарплаты ₽")}
            {field("advanceDate", "Дата аванса", "date")}
          </details>
        )}
      <h3>Лимиты</h3>
      <div className="fields">
        {Object.keys(p.limits).map((k) =>
          field(k, k + " ₽", "text", false, amount(p.limits[k])),
        )}
        {field("target", "Накопления ₽", "text", false, amount(p.target))}
      </div>
    </>
  );
  const makePlan = (p: Obj) => ({
    ...p,
    items: p.items.flatMap((i: Obj) => {
      const advance = i.id === "salary" ? cents(f.advanceAmount) : 0;
      const total = cents(f[i.id] || amount(i.amount));
      if (advance < 0 || advance > total)
        throw Error("Аванс превышает зарплату");
      return [
        {
          ...i,
          date: f["date" + i.id] || null,
          amount: total - advance,
        },
        ...(advance
          ? [
              {
                id: "advance",
                kind: "income",
                name: "Аванс",
                date: f.advanceDate || null,
                amount: advance,
              },
            ]
          : []),
      ];
    }),
    limits: Object.fromEntries(
      Object.keys(p.limits).map((k) => [k, cents(f[k] || amount(p.limits[k]))]),
    ),
    target: cents(f.target || amount(p.target)),
  });
  if (d.setup)
    return shell(
      <main className="welcome">
        <form
          className="setup"
          onSubmit={(e) => {
            e.preventDefault();
            if (phase === 0) {
              setPhase(1);
              return;
            }
            action(async () => {
              const start = f.start || m + "-01",
                schedules = makePlan(plan);
              const accounts = [
                ["t", "Т-Банк"],
                ...(!f.partial ? [["s", "Сбер"]] : []),
                ["save", "Накопительный счёт"],
              ].map(([id, name]) => ({
                id,
                name,
                kind: id === "save" ? "saving" : "card",
                date: start,
                opening: f[id] ? cents(f[id]) : id === "save" ? 9500000 : null,
              }));
              await write("setup", {
                start,
                zone: f.zone || "Europe/Moscow",
                partial: !!f.partial,
                schedules,
                accounts,
              });
            });
          }}
        >
          <div className="cover">
            <div className="logo">Catyq</div>
            {artwork(0)}
          </div>
          <div className="steps">
            {["Счета", "Бюджет"].map((x, i) => (
              <button
                type="button"
                key={x}
                aria-current={i === phase ? "step" : undefined}
                onClick={() => {
                  setPhase(i);
                  window.scrollTo(0, 0);
                }}
              >
                {i + 1}. {x}
              </button>
            ))}
          </div>
          {phase === 0 ? (
            <>
              <h2>Остатки на начало дня</h2>
              <p>
                Впишите суммы до первой операции. Неизвестные остатки можно
                уточнить позже в разделе «Счета».
              </p>
              <div className="pair">
                {field("start", "Начало учёта", "date")}
                {field("zone", "Часовой пояс", "text", false, "Europe/Moscow")}
              </div>
              {toggle("partial", "Только Т-Банк")}
              <div className="pair">
                {field("t", "Т-Банк ₽")}
                {!f.partial && field("s", "Сбер ₽")}
              </div>
              {field("save", "Накопительный счёт ₽", "text", false, "95000")}
              <small>
                Если оставить поле пустым, начальный капитал составит 95 000 ₽
                по шаблону.
              </small>
              {primary("Перейти к бюджету →", () => {
                setPhase(1);
                window.scrollTo(0, 0);
              })}
            </>
          ) : (
            <>
              <h2>План на первый месяц</h2>
              <p>Уточните даты поступлений и платежей для прогноза по дням.</p>
              {planFields(plan)}
              {primary("Создать бюджет")}
            </>
          )}
          {fail}
        </form>
      </main>,
    );
  const season = Math.floor((+today.slice(5, 7) % 12) / 3),
    time =
      d.hour < 6 || d.hour >= 22 ? 3 : d.hour < 10 ? 0 : d.hour < 18 ? 2 : 1;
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
  const missingIncome = (i: Obj) =>
    i.kind === "income" &&
    i.overdue &&
    !["closed", "cancelled", "draft"].includes(i.status);
  const recordItem = (i: Obj) =>
    tx({
      name: i.name,
      date: i.date && i.date <= today ? i.date : defaultDate,
      kind: i.kind === "income" ? "income" : "expense",
      amount:
        i.kind === "income"
          ? (items.find((x) => x.id === i.id)?.amount || 0) - i.fact
          : -i.left,
      item: i.id,
      category: i.category || i.name,
      account: i.account || card,
    });
  const item = (i: Obj) =>
    row(
      i.id,
      !i.left && !missingIncome(i)
        ? Check
        : i.kind === "income"
          ? ArrowDownLeft
          : i.route
            ? Route
            : icon(
                i.id === "home" || i.id === "net" ? i.id : i.id + " " + i.name,
              ),
      i.name,
      fmt(i.date) +
        (missingIncome(i)
          ? " · не подтверждено"
          : i.fact
            ? " · оплачено " + cash(i.fact)
            : i.status === "cancelled"
              ? " · отменено"
              : i.status === "draft"
                ? " · черновик"
                : ""),
      missingIncome(i) ? i.amount - i.fact : i.left || i.fact,
      () => event(i),
      undefined,
      missingIncome(i) || (i.overdue && !!i.left),
    );
  const pending = items.filter((i) => i.left && i.kind !== "income");
  const openImport = () =>
    open("Выписка", {
      account: card,
      ...b.profiles?.[card + ":Основной"],
    });
  const calc = () => open("Как посчитано");
  const category = (c: Obj) =>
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
  const goal = (g: Obj = {}) =>
    open("Цель", {
      ...g,
      amount: amount(g.amount),
      allocated: amount(g.allocated),
    });
  const editPlan = (p: Obj, s: string) =>
    open(s, {
      ...Object.fromEntries(
        p.items.flatMap((i: Obj) => [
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
  const savings = (
    <>
      <h2>Накопления</h2>
      {line("Цель месяца", d.target, () => editPlan(plan, "Бюджет"))}
      {line("Чистые переводы", d.saved, () => listing("Перевод"))}
      {line("По текущему плану", d.forecast, calc)}
      {line("Накоплено ранее", d.previous_capital)}
    </>
  );
  const styleSwitch = buttons(
    { classic: "Классика", manga: "Манга" },
    style,
    setStyle,
  );
  const calendar = Array.from(
    { length: new Date(+m.slice(0, 4), +m.slice(5), 0).getDate() },
    (_, k) => ({ date: m + "-" + String(k + 1).padStart(2, "0") }),
  );
  const dayRows = d.flow as Obj[],
    offset = Math.max(
      0,
      Math.min(
        calendar.length - 7,
        calendar.findIndex((x) => x.date >= (weekAnchor || today)) - 1,
      ),
    );
  const fieldCalendar = () => (
    <input
      type="date"
      aria-label="День плана"
      min={m + "-01"}
      max={calendar.at(-1)?.date}
      value={day}
      onChange={(e) => selectDay(e.target.value)}
    />
  );
  const conflicts: Obj[] =
    batch?.rows?.filter((r: Obj) => r.candidate && !r.duplicate) ?? [];
  const sameImports = conflicts.filter((r) => r.same_import);
  const remainingMatches = sameImports.filter((r) => !f.decisions?.[r.id]);
  const matchChoice = (r: Obj) => (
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
  const currentMonth = today.startsWith(m);
  const pastMonth = m < today.slice(0, 7);
  const headline = cash(pastMonth ? d.result : d.daily);
  const shortfall = !hidden && !pastMonth && d.free < 0;
  const lowCash = currentMonth && !hidden && d.cash != null && d.cash < d.daily;
  const compactExpense = modal === "Операция" && f.kind === "expense" && !f.id;
  const recentCategories =
    modal !== "Операция" || f.kind !== "expense"
      ? []
      : [
          ...new Set<string>([
            ...recent,
            ...cats.map((c) => c.name),
            "Быт",
            "Развлечения",
            ...names,
          ]),
        ]
          .filter((k) => names.includes(k))
          .slice(0, 4);
  const quickCategories = compactExpense && recentCategories.length > 0;
  const customCategory =
    manualCategory || !recentCategories.includes(f.category);
  const dateAndAccount = modal === "Операция" && (
    <div className="pair">
      {field("date", "Дата", "date", true)}
      {select("account", "Счёт", accountOptions)}
    </div>
  );
  const planLink =
    modal === "Операция" &&
    ["expense", "income"].includes(f.kind) &&
    select("itemId", "Связать с планом", {
      "": "Без привязки",
      ...Object.fromEntries(
        items
          .filter((i) => (i.kind === "income") === (f.kind === "income"))
          .map((i) => [i.id, i.name]),
      ),
    });
  const notes = modal === "Операция" && (
    <div className="fields">
      {field("name", "Описание")}
      {field("note", "Комментарий")}
    </div>
  );
  const partialNotice = b.partial && (
    <p className="partial">
      Учтён только Т-Банк. Подтвердите доходы и платежи Сбера вручную.
    </p>
  );
  const filtered = rows
    .filter((t) => !bank || t.account === bank)
    .filter((t) =>
      scope === "budget"
        ? t.kind !== "transfer"
        : scope === "review"
          ? t.kind === "unknown" || t.category === "Без категории"
          : true,
    )
    .filter((t) =>
      [
        t.name,
        t.category,
        t.note,
        t.date,
        types[t.kind],
        acc(t.account),
        items.find((i) => i.id === t.item)?.name,
        amount(Math.abs(t.amount)),
        ...(t.parts || []).map((a: Obj) => a.category),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const review = (t: Obj) =>
    t.kind === "unknown" ||
    (t.kind === "expense" && t.category === "Без категории");
  const logout = (all = false) =>
    action(async () => {
      await api("auth/" + (all ? "revoke-all" : "logout"), {});
      query.removeQueries({ type: "inactive" });
      location.replace("/");
    });
  const accountEdit = (a: Obj) =>
    open("Счёт", {
      ...a,
      opening: amount(a.opening),
      bank_balance: amount(a.bank_balance),
    });
  const timeline = d.projection.slice(0, Number(range) + 1) as number[],
    peak = Math.max(1, ...timeline),
    base = Math.min(0, ...timeline);
  const points = timeline.map((n, i) => [
    10 + (340 * i) / Number(range),
    120 - (105 * (n - base)) / (peak - base),
  ]);
  const monthPicker = (
    <div className="month">
      {" "}
      <button
        title="Предыдущий месяц"
        onClick={() => {
          setMonth(shift(m, -1));
          selectDay("");
          pick([]);
        }}
      >
        <ChevronLeft />
      </button>
      <button
        onClick={() => {
          setMonth("");
          selectDay("");
          pick([]);
        }}
      >
        {monthName(m)}
        {plan.closed ? " · закрыт" : ""}
      </button>
      <button
        title="Следующий месяц"
        onClick={() => {
          setMonth(shift(m, 1));
          selectDay("");
          pick([]);
        }}
      >
        <ChevronRight />
      </button>
    </div>
  );
  const routeLine = () => ({
    name: "",
    category: "Топливо",
    amount: "",
    cover: "",
    date: day || defaultDate,
  });
  const previewData = async (path: string, data: Obj) =>
    show(await api(path + "?month=" + m, { version: revision.current, data }));
  const routeData = () => ({
    lines: f.lines.map((l: Obj) => ({
      ...l,
      status: "open",
      cover: cents(l.cover),
      amount: cents(l.amount),
    })),
  });
  const logLabels: Obj = {
    accounts: "Счёт",
    goals: "Цель",
    transactions: "Операция",
    tx: "Операция",
    plans: "План",
    rules: "Правило",
    schedules: "Шаблон",
    preferences: "Настройки",
    loan_payments: "График кредита",
  };
  return shell(
    <>
      <div className="layout">
        <aside>
          <div className="logo">Catyq</div>
          <nav>
            {titles.map((s, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={i}
                  aria-current={tab === i ? "page" : undefined}
                  onClick={() => nav(i)}
                >
                  <Icon />
                  {s}
                </button>
              );
            })}
          </nav>
          <div className="appearance">{styleSwitch}</div>
          <button onClick={() => logout()}>
            <LogOut /> Выйти
          </button>
        </aside>
        <main>
          <header>
            <h1>
              {tab === 0 ? (
                <>
                  <span className="mobile logo">Catyq</span>
                  <span className="desktop">Сегодня</span>
                </>
              ) : (
                titles[tab]
              )}
            </h1>
            <div className="desktop">{monthPicker}</div>
            <button className="import desktop" onClick={openImport}>
              <Upload size={19} />
              Выписка
            </button>
            <button
              className="square desktop"
              title="Тема"
              onClick={() => paint(dark ? "light" : "dark")}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="square"
              title="Приватность"
              onClick={() => hide(hidden ? "off" : "on")}
            >
              {hidden ? <EyeOff /> : <Eye />}
            </button>
            <button
              disabled={plan.closed}
              className="square add"
              title={
                plan.closed
                  ? "Сначала откройте месяц для пересмотра"
                  : "Новая операция"
              }
              onClick={() => tx()}
            >
              <Plus />
              <span className="desktop">Операция</span>
            </button>
          </header>
          <div className="mobile">
            <div className="pair">
              {monthPicker}
              <button onClick={openImport}>
                <Upload size={17} /> Выписка
              </button>
            </div>
          </div>
          {plan.closed && (
            <button className="notice" onClick={() => open("Сверка месяца")}>
              Месяц закрыт · {d.as_of && fmt(d.as_of)} · Пересмотреть{" "}
              <ChevronRight />
            </button>
          )}
          {tab === 0 && (
            <div className="bankstrip">
              <button className="freshness" onClick={openImport}>
                {b.partial && "Только Т-Банк · "}
                {d.last_import
                  ? "Импорт " +
                    fmt(d.last_import.slice(0, 10), {
                      day: "numeric",
                      month: "short",
                    })
                  : "Выписка не загружена"}
                {d.stale && " · Данные устарели"}
              </button>
              {accounts
                .filter((a) => a.kind === "card" && a.checked)
                .map((a) => (
                  <button
                    className="desktop"
                    key={a.id}
                    onClick={() => accountEdit(a)}
                  >
                    {a.name} · сверено {fmt(a.checked)}
                  </button>
                ))}
              <button
                aria-label="Уведомления"
                onClick={() => open("Уведомления")}
              >
                <Bell size={17} /> {hidden ? "" : d.alerts?.length}
              </button>
            </div>
          )}
          {tab === 4 && (
            <>
              {d.backup_stale && (
                <p className="warning">
                  Нет доступной резервной копии за последние сутки
                </p>
              )}
              <p>
                Последнее пробное восстановление —{" "}
                {d.backup_verified_at
                  ? new Date(d.backup_verified_at).toLocaleString("ru")
                  : "нет данных"}
              </p>
            </>
          )}
          {(tab === 1 || tab === 4) && partialNotice}
          {tab === 0 && (
            <div className="grid home">
              <section className="overview">
                <div
                  className={
                    "hero " +
                    (d.stale ? "stale " : "") +
                    (motion === "hide" ? "plain" : "") +
                    (art ? " ink" : " color")
                  }
                >
                  <button className="figures" onClick={calc}>
                    <span className="daily-label">
                      {pastMonth
                        ? "Итог месяца"
                        : !currentMonth
                          ? "В день по плану"
                          : d.stale || lowCash || d.cash == null
                            ? "На сегодня по плану"
                            : "Можно потратить сегодня"}
                    </span>
                    <em
                      style={{
                        fontSize: `min(var(--headline-max), ${Math.min(21, 158 / headline.length)}cqi)`,
                      }}
                    >
                      {headline}
                    </em>
                    <span className="daily-caption">
                      {pastMonth
                        ? "Доходы за вычетом расходов"
                        : d.available > 0 && !hidden
                          ? cash(d.available) + " на " + d.days + " дн."
                          : hidden
                            ? "Бюджет на день"
                            : "Бюджет на день исчерпан"}
                    </span>
                    {shortfall && (
                      <span className="shortfall">
                        По плану не хватает <b>{cash(-d.free)}</b>
                      </span>
                    )}
                    {!hidden && !pastMonth && !shortfall && d.mood === 3 && (
                      <span>Близко к лимиту</span>
                    )}
                    <strong>
                      Как посчитано <ChevronRight size={16} />
                    </strong>
                  </button>
                  <button
                    className={"picture time" + time + " season" + season}
                    onClick={gallery}
                    aria-label={hidden ? "Маскот" : moods[mood]}
                  >
                    <img alt="" src={src(mood)} />
                    {!hidden && reaction != null && (
                      <span
                        className={"celebration reaction" + reaction}
                        aria-label={moods[reaction]}
                      >
                        {Array.from({ length: 9 }, (_, i) => (
                          <i
                            key={i}
                            style={{
                              left: i * 11 + 3 + "%",
                              animationDelay: i * 0.14 + "s",
                            }}
                          >
                            {reaction === 2 ? "₽" : reaction === 5 ? "✦" : "✧"}
                          </i>
                        ))}
                      </span>
                    )}
                    {art && (
                      <span aria-hidden="true" className="spark">
                        {["❄", "❀", "✦", "❧"][season]}
                      </span>
                    )}
                  </button>
                </div>
                {!hidden &&
                  items.filter(missingIncome).map((i) => (
                    <button
                      key={i.id}
                      className="notice"
                      onClick={() => event(i)}
                    >
                      <Banknote size={18} />
                      {i.name} · {fmt(i.date)} · Подтвердить доход{" "}
                      <ChevronRight size={16} />
                    </button>
                  ))}
                {lowCash && (
                  <p className="warning">На счетах меньше дневного бюджета</p>
                )}
                {!hidden && d.shortage && (
                  <p className="warning">
                    {fmt(d.shortage.date)} может не хватить{" "}
                    {cash(d.shortage.amount)}
                  </p>
                )}
              </section>
              <section className="upcoming">
                <h2>
                  Ближайшие платежи
                  <button onClick={() => nav(2)}>Весь план</button>
                </h2>
                {pending
                  .slice()
                  .sort((a, b) => (a.date || "z").localeCompare(b.date || "z"))
                  .slice(0, 3)
                  .map(item)}
                {!pending.length && <p>Все платежи выполнены</p>}
                <button className="outline" onClick={() => event()}>
                  <Plus size={19} /> Запланировать
                </button>
              </section>
              <div className="monthly">
                <h2>
                  За месяц
                  <button onClick={() => open("Сверка месяца")}>
                    Сверить месяц
                  </button>
                </h2>
                <div className="summary-list">
                  <section className="expenses">
                    <details>
                      <summary>
                        <ShoppingBasket />
                        <span>
                          Расходы<b>{cash(d.gross)}</b>
                        </span>
                        <ChevronDown />
                      </summary>
                      <div className="summary-body">
                        <div className="spend">
                          <button onClick={() => nav(1)}>
                            Все операции <ChevronRight size={16} />
                          </button>
                          <button onClick={() => editPlan(plan, "Бюджет")}>
                            Лимиты{" "}
                            <b>{cash(cats.reduce((s, c) => s + c.limit, 0))}</b>
                          </button>
                        </div>
                        {cats.map(category)}
                      </div>
                    </details>
                  </section>
                  <section className="accounts">
                    <details>
                      <summary>
                        <Wallet />
                        <span>
                          На текущих счетах
                          <b>
                            {d.cash == null && !hidden
                              ? "Остаток не подтверждён"
                              : cash(d.cash)}
                          </b>
                        </span>
                        <ChevronDown />
                      </summary>
                      <div className="summary-body">
                        {accounts.map((a, i) =>
                          line(
                            a.name,
                            d.balances[i]?.balance ?? "Указать остаток",
                            () => accountEdit(a),
                          ),
                        )}
                        {d.low != null &&
                          line("Минимум до поступления", d.low, () =>
                            open("Прогноз по дням"),
                          )}
                        {d.next && line("Следующее поступление", fmt(d.next))}
                        <button
                          className="outline"
                          onClick={() => open("Счета")}
                        >
                          Сверить счета
                        </button>
                      </div>
                    </details>
                  </section>
                  <section className="savings">
                    <details>
                      <summary>
                        <PiggyBank />
                        <span>
                          Накопления<b>{cash(d.capital)}</b>
                        </span>
                        <ChevronDown />
                      </summary>
                      <div className="summary-body">
                        <button className="fund" onClick={() => nav(3)}>
                          <span>
                            Прогноз за месяц<b>{cash(d.forecast)}</b>
                          </span>
                          <ChevronRight size={18} />
                        </button>
                        {line("Цель месяца", d.target, () =>
                          editPlan(plan, "Бюджет"),
                        )}
                        {line("Переведено", d.saved, () => listing("Перевод"))}
                        {line("Накоплено ранее", d.previous_capital)}
                      </div>
                    </details>
                  </section>
                </div>
              </div>
            </div>
          )}
          {tab === 1 && (
            <>
              <div className="metrics">
                {[
                  ["Расходы", d.gross],
                  ["Получено", d.received],
                  ["Средний чек", d.average],
                ].map(([k, n]) => (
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
                {(selecting || filtered.some((t) => t.kind === "expense")) && (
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
                    {rows.length
                      ? "Ничего не найдено"
                      : "За месяц ещё нет операций"}
                  </h3>
                  {rows.length ? (
                    <button onClick={() => listing("")}>
                      Сбросить фильтры
                    </button>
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
                  <div
                    key={t.id}
                    className={selecting ? "entry selecting" : "entry"}
                  >
                    {selecting && t.kind === "expense" && (
                      <input
                        type="checkbox"
                        aria-label={"Выбрать " + t.name}
                        checked={picked.includes(t.id)}
                        onChange={() => togglePick(t.id)}
                      />
                    )}
                    <button
                      className="record"
                      disabled={selecting && t.kind !== "expense"}
                      onClick={() => (selecting ? togglePick(t.id) : tx(t))}
                    >
                      <span>
                        {fmt(t.date, { day: "2-digit", month: "short" })}
                      </span>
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
                line(
                  "Показано " + limit + " из " + filtered.length,
                  "Ещё 100",
                  () => setLimit(limit + 100),
                )}
            </>
          )}
          {tab === 2 && (
            <div className="grid plan">
              <section className="dates">
                <div className="calendar">
                  {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((x) => (
                    <b key={x}>{x}</b>
                  ))}
                  {calendar.map(({ date }, i) => {
                    const due = items.filter((x) => x.date === date && x.left);
                    return (
                      <button
                        key={date}
                        style={
                          i === 0
                            ? {
                                gridColumnStart:
                                  ((new Date(date + "T12:00").getDay() + 6) %
                                    7) +
                                  1,
                              }
                            : undefined
                        }
                        className={date === today ? "today" : ""}
                        aria-pressed={day === date}
                        onClick={() => selectDay(day === date ? "" : date)}
                      >
                        {i + 1}
                        <small>
                          {due.length
                            ? due
                                .map((x) => (x.kind === "income" ? "+" : "●"))
                                .slice(0, 3)
                                .join(" ")
                            : " "}
                        </small>
                      </button>
                    );
                  })}
                </div>
                <div className="week">
                  {calendar.slice(offset, offset + 7).map((r) => (
                    <button
                      key={r.date}
                      aria-pressed={(day || today) === r.date}
                      onClick={() => setDay(day === r.date ? "" : r.date)}
                    >
                      {fmt(r.date, { weekday: "short" })}
                      <b>{+r.date.slice(8)}</b>
                      {items.some((i) => i.date === r.date) ? "•" : ""}
                    </button>
                  ))}
                </div>
                <div className="cover">
                  <div>
                    {!hidden && d.free < 0
                      ? "По плану не хватает"
                      : "Свободно сверх плана"}
                    <em>{cash(Math.abs(d.free))}</em>
                    <small>Цель накоплений · {cash(d.target)}</small>
                  </div>
                  {artwork(7)}
                </div>
              </section>
              <section className="plan-actions">
                {primary("Добавить событие", () =>
                  event({ date: day || defaultDate }),
                )}
                <div>
                  {line("Запланировать поездку", "", () =>
                    event({
                      name: "Поездка в Челны",
                      date: day || defaultDate,
                    }),
                  )}
                  {line("Маршрут на несколько дней", "", () =>
                    open("Маршрут", { lines: [routeLine(), routeLine()] }),
                  )}
                  {line("Изменить бюджет", "", () => editPlan(plan, "Бюджет"))}
                  {line("Прогноз по дням", "", () => open("Прогноз по дням"))}

                  {line(
                    "Сверка месяца",
                    plan.closed ? "Закрыт" : "Открыт",
                    () => open("Сверка месяца"),
                  )}
                </div>
              </section>
              <section className="agenda">
                <h2>
                  {day ? fmt(day) : "Предстоит"}
                  {day && (
                    <button onClick={() => selectDay("")}>Весь месяц</button>
                  )}
                </h2>
                {!pending.some((i) => i.date && (!day || i.date === day)) && (
                  <small>На эти даты нет платежей</small>
                )}
                <div className="mobile">{fieldCalendar()}</div>
                {pending
                  .filter((i) => i.date && (!day || i.date === day))
                  .map(item)}
                {pending.some((i) => !i.date) && <h2>Без даты</h2>}
                {pending.filter((i) => !i.date).map(item)}
                {items.some((i) => i.kind === "income") && <h2>Поступления</h2>}
                {items.filter((i) => i.kind === "income").map(item)}
                {items.some((i) => !i.left && i.kind !== "income") && (
                  <h2>Завершено</h2>
                )}
                {items.filter((i) => !i.left && i.kind !== "income").map(item)}
              </section>
            </div>
          )}
          {tab === 3 && (
            <div className="grid">
              <section>
                <div className="cover">
                  <div>
                    Всего накоплено<em>{cash(d.capital)}</em>
                    <small>Через полгода · {cash(d.projection[6])}</small>
                  </div>
                  {artwork(5)}
                </div>
                {buttons(
                  { "3": "3 мес.", "6": "6 мес.", "12": "Год" },
                  range,
                  setRange,
                )}
                {!hidden && (
                  <svg
                    className="chart"
                    viewBox="0 0 360 148"
                    role="img"
                    aria-label="Прогноз накоплений"
                  >
                    {[20, 55, 90, 120].map((y) => (
                      <path
                        key={y}
                        d={"M10 " + y + "h340"}
                        stroke="currentColor"
                        opacity=".25"
                        strokeDasharray="4"
                      />
                    ))}
                    <polygon
                      points={
                        "10,120 " +
                        points.map((p) => p.join(",")).join(" ") +
                        " 350,120"
                      }
                      fill="currentColor"
                      opacity=".12"
                    />
                    <polyline
                      points={points.map((p) => p.join(",")).join(" ")}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    />
                    {points.map(([x, y], i) => (
                      <g key={i}>
                        <circle
                          cx={x}
                          cy={y}
                          r={4}
                          fill="var(--bg)"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <title>{cash(timeline[i])}</title>
                        </circle>
                        {(Number(range) < 12 || i % 2 === 0) && (
                          <text
                            x={x}
                            y="140"
                            fontSize="10"
                            textAnchor={
                              i === 0
                                ? "start"
                                : i === timeline.length - 1
                                  ? "end"
                                  : "middle"
                            }
                            fill="currentColor"
                          >
                            {i === 0
                              ? "Сейчас"
                              : fmt(d.timeline[i - 1].month + "-01", {
                                  month: "short",
                                }).slice(0, 3)}
                          </text>
                        )}
                      </g>
                    ))}
                  </svg>
                )}
                {line("Прогноз на год", d.projection[12], () =>
                  open("Прогноз капитала"),
                )}
                {line("Автокредит", b.loan_end || "Ещё 2–3 платежа", () =>
                  open("Автокредит", {
                    ...b,
                    payments: b.loan_payments.map((p: Obj) => ({
                      ...p,
                      amount: amount(p.amount),
                    })),
                    debt: amount(b.debt),
                    last_payment: amount(b.last_payment),
                  }),
                )}
              </section>
              <section>
                <h2>Мои цели</h2>
                {d.goals.map((g: Obj) =>
                  row(
                    g.id,
                    ShieldCheck,
                    g.name,
                    "Из " + cash(g.amount),
                    g.balance,
                    () => goal(g),
                    g.balance / (g.amount || 1),
                  ),
                )}
                {line("Не распределено", d.unassigned)}
                {primary("Добавить цель", () => goal())}
                {savings}
              </section>
            </div>
          )}
          {tab === 4 && (
            <div className="grid">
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
                {row("r", ChartColumn, "Отчёты", "", "", () => open("Отчёты"))}
                {row("s", Settings, "Шаблон месяца", "", "", () =>
                  editPlan(b.schedules, "Шаблон месяца"),
                )}
                {row(
                  "c",
                  SlidersHorizontal,
                  "Правила",
                  "",
                  b.rules.length + "",
                  () => open("Правила"),
                )}
                {line("Категории и уведомления", "", () =>
                  open("Настройки бюджета", {
                    ...prefs,
                    freshness: d.freshness,
                  }),
                )}
                {line("Сверка месяца", "", () => open("Сверка месяца"))}
                {line("Журнал изменений", "", () => open("Журнал изменений"))}
              </section>
              <section>
                <h2>Счета</h2>
                {accounts.map((a, i) =>
                  row(
                    a.id,
                    Wallet,
                    a.name,
                    a.checked ? "Сверка · " + fmt(a.checked) : "Нет сверки",
                    cash(d.balances[i].balance),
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
                {line("Выйти", "", () => logout())}
                {line("Выйти на всех устройствах", "", () => logout(true))}
              </section>
            </div>
          )}
        </main>
      </div>
      <datalist id="categories">
        {names.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </datalist>
      <dialog
        aria-labelledby="modal-heading"
        className={
          ["Отчёты", "Реакции маскота", "Маршрут", "Прогноз капитала"].includes(
            modal,
          ) ||
          (modal === "Выписка" && batch)
            ? "wide"
            : ""
        }
        ref={dialog}
        onCancel={close}
        onClick={(e) => {
          // Reveal the expanded controls above the sticky save button.
          const section = (e.target as Element).closest(
            "summary",
          )?.parentElement;
          if (!(section instanceof HTMLDetailsElement) || section.open) return;
          requestAnimationFrame(() => {
            if (section.open && section.isConnected)
              section.scrollIntoView({ block: "nearest" });
          });
        }}
      >
        <header>
          <h2 id="modal-heading">{modal}</h2>
          <button className="square" onClick={close} title="Закрыть">
            <X />
          </button>
        </header>
        {hidden && !["Реакции маскота"].includes(modal) ? (
          primary("Показать суммы", () => hide("off"))
        ) : (
          <form
            key={modal}
            onSubmit={(e) => {
              e.preventDefault();
              action(async () => {
                switch (modal) {
                  case "Операция": {
                    const original =
                      f.kind === "refund"
                        ? rows.find((t) => t.id === f.original)
                        : null;
                    const data = {
                      ...f,
                      id: f.id || undefined,
                      name: f.name || f.category,
                      amount:
                        cents(f.amount) *
                        (f.kind === "expense" ||
                        (f.kind === "transfer" && !f.incoming)
                          ? -1
                          : 1),
                      category: original?.category || f.category,
                      item: f.itemId || "",
                      peer: f.kind === "transfer" ? f.peer || "" : "",
                      funded: cents(f.funded),
                      parts: f.split
                        ? [
                            {
                              amount: cents(f.first),
                              category: f.category,
                              item: f.itemId,
                            },
                            {
                              amount: cents(f.amount) - cents(f.first),
                              category: f.second,
                            },
                          ]
                        : f.parts || [],
                    };
                    return write(
                      "transactions" + (f.id ? "/" + f.id : ""),
                      data,
                      f.id ? "PATCH" : "POST",
                    );
                  }
                  case "Планирование":
                    return write(
                      "events" + (f.id ? "/" + f.id : ""),
                      { ...eventData(), id: f.id || undefined },
                      f.id ? "PATCH" : "POST",
                    );
                  case "Счёт":
                    return write(
                      "accounts" + (f.id ? "/" + f.id : ""),
                      {
                        ...f,
                        opening: f.opening ? cents(f.opening) : null,
                        bank_balance: f.bank_balance
                          ? cents(f.bank_balance)
                          : null,
                        checked: f.checked || null,
                      },
                      f.id ? "PATCH" : "POST",
                    );
                  case "Цель":
                    return write(
                      "goals" + (f.id ? "/" + f.id : ""),
                      {
                        ...f,
                        priority: +f.priority || 0,
                        amount: cents(f.amount),
                        allocated: cents(f.allocated),
                        deadline: f.deadline || null,
                      },
                      f.id ? "PATCH" : "POST",
                    );
                  case "Автокредит":
                    return write("loans", {
                      loan_end: f.loan_end,
                      debt: f.debt ? cents(f.debt) : null,
                      last_payment: f.last_payment
                        ? cents(f.last_payment)
                        : null,
                      raised: f.raised,
                      payments: f.payments.map((p: Obj) => ({
                        ...p,
                        amount: cents(p.amount),
                      })),
                    });
                  case "Правила":
                    return write(
                      "rules" + (f.id ? "/" + f.id : ""),
                      { ...f, priority: Number(f.priority || 0) },
                      f.id ? "PATCH" : "POST",
                    );
                  case "Настройки бюджета":
                    return write("preferences", {
                      ...f,
                      freshness: +f.freshness,
                      categories: [
                        ...new Set([
                          ...f.categories,
                          ...(f.extra || "")
                            .split(",")
                            .map((x: string) => x.trim())
                            .filter(Boolean),
                        ]),
                      ],
                    });
                  case "Маршрут":
                    return write("routes", routeData());
                  case "Повторение":
                    return write("schedules", {
                      ...b.schedules,
                      items: [
                        ...b.schedules.items.filter((i: Obj) => i.id !== f.id),
                        {
                          ...f,
                          id: f.id || uid(),
                          amount: cents(f.amount),
                          interval: Number(f.interval || 1),
                          date: f.date || null,
                          dates: (f.list || "")
                            .split(",")
                            .map((v: string) => v.trim())
                            .filter(Boolean),
                        },
                      ],
                    });
                  case "Бюджет":
                    return write(
                      "plans/" + m,
                      { ...makePlan(plan), save_date: f.save_date || null },
                      "PUT",
                    );
                  case "Шаблон месяца":
                    return write("schedules", makePlan(b.schedules));
                  case "Категоризация":
                    return write("categories", {
                      ids: picked,
                      category: f.category,
                    });
                  case "Выписка": {
                    if (batch) {
                      const options = {
                        decisions: f.decisions || {},
                        links: f.links || {},
                        profile_name: pdfImport ? "" : f.profile_name || "",
                        reopen: !!f.reopen,
                      };
                      if (batch.closed?.length && !preview)
                        return previewData(
                          "imports/" + batch.id + "/preview",
                          options,
                        );
                      if (batch.closed?.length && !f.reopen)
                        throw Error("Подтвердите повторное открытие месяцев");
                      await write("imports/" + batch.id + "/apply", options);
                      nav(1);
                      return;
                    }
                    const { account, file, total_in, total_out, ...settings } =
                      f;
                    const profile = pdfImport
                      ? {}
                      : {
                          ...settings,
                          header: +f.header || 0,
                          sheet: +f.sheet || 0,
                          total_in: total_in ? cents(total_in) : null,
                          total_out: total_out ? cents(total_out) : null,
                        };
                    let res = await api(
                      "imports?async=1&account=" +
                        encodeURIComponent(account) +
                        "&profile=" +
                        encodeURIComponent(JSON.stringify(profile)),
                      file,
                    );
                    while (res.status === "processing") {
                      await new Promise((resolve) => setTimeout(resolve, 500));
                      res = await api("imports/" + res.id);
                    }
                    if (res.status === "error") throw Error(res.message);
                    setBatch(res);
                    return;
                  }
                }
              });
            }}
          >
            {modal === "Как посчитано" && (
              <>
                <div className="calculation">
                  <span>
                    {pastMonth
                      ? "Итог месяца"
                      : currentMonth
                        ? "На сегодня по плану"
                        : "В день по плану"}
                  </span>
                  <em>{headline}</em>
                  <p>
                    {pastMonth
                      ? "Из поступлений вычли расходы за месяц."
                      : d.available > 0
                        ? cash(d.available) +
                          " делим на оставшиеся дни (" +
                          d.days +
                          "). Округляем вниз до копейки."
                        : "После расходов, будущих платежей и накоплений на повседневные траты пока ничего не осталось."}
                  </p>
                </div>
                {line("Уже получено", d.received)}
                {pastMonth ? (
                  line("Потрачено", d.gross)
                ) : (
                  <>
                    {line("Ещё ожидается", d.expected)}
                    {line("Потрачено из бюджета", d.actual)}
                    {!!d.funded && line("Отдельно из накоплений", d.funded)}
                    {line("Предстоящие платежи", d.pending)}
                    {line("Цель накоплений", d.target)}
                    {line("Остаток на месяц", d.available)}
                    <p>
                      Дневной бюджет включает траты по категориям. На них до
                      конца месяца запланировано {cash(d.variable)}.
                    </p>
                    {line(
                      shortfall
                        ? "Не хватает на весь план"
                        : "Свободно сверх плана",
                      Math.abs(d.free),
                    )}
                    {shortfall &&
                      primary("Проверить бюджет", () =>
                        editPlan(plan, "Бюджет"),
                      )}
                  </>
                )}
                {b.partial && partialNotice}
              </>
            )}
            {modal === "Операция" && (
              <>
                {buttons(
                  {
                    expense: "Расход",
                    income: "Доход",
                    transfer: "Перевод",
                    refund: "Возврат",
                  },
                  f.kind,
                  (kind) => {
                    if (kind === f.kind) return;
                    setManualCategory(false);
                    form({
                      ...f,
                      kind,
                      category: kind === "expense" ? "Продукты" : types[kind],
                      itemId: "",
                      split: false,
                      parts: [],
                      funded: "",
                      goal: "",
                    });
                  },
                )}
                <div className="amount">
                  {field("amount", "Сумма ₽", "text", true, "0,00")}
                </div>
                {f.kind === "expense" && (
                  <>
                    {quickCategories ? (
                      <div className="category-title">Категория</div>
                    ) : (
                      field("category", "Категория", "text", true)
                    )}
                    <div
                      className="chips"
                      role="group"
                      aria-label="Быстрый выбор категории"
                    >
                      {recentCategories.map((k) => (
                        <button
                          aria-pressed={k === f.category && !manualCategory}
                          key={k}
                          type="button"
                          onClick={() => {
                            setManualCategory(false);
                            put("category", k);
                          }}
                        >
                          {k}
                        </button>
                      ))}
                      {quickCategories && (
                        <button
                          type="button"
                          aria-pressed={customCategory}
                          onClick={() => {
                            if (!customCategory) {
                              setManualCategory(true);
                              put("category", "");
                            }
                          }}
                        >
                          Другая
                        </button>
                      )}
                    </div>
                    {quickCategories &&
                      customCategory &&
                      field("category", "Название категории", "text", true)}
                  </>
                )}
                {compactExpense ? (
                  <details className="purchase-options" key={f.kind}>
                    <summary>
                      <span>
                        {f.date === today ? "Сегодня" : fmt(f.date)} ·{" "}
                        {acc(f.account)}
                        <small>
                          {f.itemId
                            ? items.find((i) => i.id === f.itemId)?.name
                            : f.name || "Дата, счёт и комментарий"}
                        </small>
                      </span>
                    </summary>
                    {dateAndAccount}
                    {planLink}
                    {notes}
                  </details>
                ) : (
                  dateAndAccount
                )}
                {f.kind === "transfer" && (
                  <>
                    {select("peer", "Другой счёт", {
                      "": "Одна сторона",
                      ...accountOptions,
                    })}
                    {toggle("incoming", "Входящий перевод")}
                  </>
                )}
                {f.kind === "refund" && (
                  <>
                    {select("original", "Покупка", {
                      "": "Выберите покупку",
                      ...Object.fromEntries(
                        rows
                          .filter((t) => t.kind === "expense")
                          .map((t) => [t.id, t.name + " " + cash(t.amount)]),
                      ),
                    })}
                    {field("original", "ID покупки в другом месяце")}
                  </>
                )}
                {!compactExpense && planLink}
                {f.id && transferOptions.length > 0 && (
                  <details>
                    <summary>Возможные переводы между счетами</summary>
                    {transferOptions.map((t) =>
                      line(
                        acc(t.account) + " · " + fmt(t.date) + " · " + t.name,
                        t.amount,
                        () =>
                          action(() =>
                            write("transfers/link", {
                              first: f.id,
                              second: t.id,
                            }),
                          ),
                      ),
                    )}
                  </details>
                )}
                {!compactExpense && (
                  <details open={!!f.id}>
                    <summary>Описание и комментарий</summary>
                    {notes}
                  </details>
                )}
                {f.kind === "expense" && (
                  <>
                    <details>
                      <summary>Чек и накопления</summary>
                      {toggle("split", "Разделить чек")}
                      {f.split ? (
                        <>
                          {field("first", "Первая часть ₽", "text", true)}
                          {field("second", "Категория остатка", "text", true)}
                        </>
                      ) : (
                        <>
                          {select("goal", "Источник", {
                            "": "Текущий бюджет",
                            ...Object.fromEntries(
                              d.goals.map((g: Obj) => [g.id, g.name]),
                            ),
                          })}
                          {field("funded", "Из ранее накопленного ₽")}
                        </>
                      )}
                    </details>
                  </>
                )}
                {f.id && (
                  <details>
                    <summary>Сведения и удаление</summary>
                    <p className="identifier">ID · {f.id}</p>
                    {line("Удалить операцию", "", () => {
                      if (confirm("Удалить операцию?"))
                        action(() =>
                          write("transactions/" + f.id, { id: f.id }, "DELETE"),
                        );
                    })}
                  </details>
                )}
                {submit(compactExpense ? "Добавить расход" : "Сохранить")}
              </>
            )}
            {modal === "Планирование" && (
              <>
                {f.route && (
                  <div className="pair">
                    {["close", "cancel"].map((x) => (
                      <button
                        type="button"
                        key={x}
                        onClick={() => {
                          if (confirm("Применить ко всем дням маршрута?"))
                            action(() => write("routes/" + f.route + "/" + x));
                        }}
                      >
                        {x === "close" ? "Завершить" : "Отменить"} маршрут
                      </button>
                    ))}
                  </div>
                )}
                {f.id && (f.left > 0 || missingIncome(f)) && (
                  <button
                    type="button"
                    className="notice"
                    onClick={() => recordItem(f)}
                  >
                    <Check size={18} />
                    {f.kind === "income"
                      ? "Подтвердить поступление"
                      : "Записать оплату"}{" "}
                    ·{" "}
                    {cash(
                      (items.find((i) => i.id === f.id)?.amount || 0) - f.fact,
                    )}
                    <ChevronRight size={17} />
                  </button>
                )}
                {field("name", "Название", "text", true)}
                <details>
                  <summary>Автоподбор для выписки</summary>
                  {field("merchant", "Точное описание продавца")}
                </details>
                <div className="pair">
                  {field("date", "Дата", "date")}
                  {select("kind", "Вид", {
                    event: "Событие",
                    bill: "Платёж",
                    income: "Доход",
                  })}
                </div>
                {select("account", "Счёт", { "": "Любой", ...accountOptions })}
                {f.kind === "event" && toggle("calc", "Рассчитать поездку")}
                {f.calc ? (
                  <>
                    <div className="pair">
                      {field("km100", "Расстояние, км")}
                      {field("liters100", "Расход, л/100 км")}
                    </div>
                    {toggle("both", "Туда и обратно")}
                    {field("price", "Цена литра ₽")}
                    {field("extra", "Парковка, дорога и прочее ₽")}
                  </>
                ) : (
                  field("amount", "Сумма ₽", "text", true)
                )}
                {f.kind === "event" && (
                  <>
                    {select(
                      "category",
                      "Категория",
                      Object.fromEntries(
                        [...cats.map((c) => c.name), "Прочее"].map((k) => [
                          k,
                          k,
                        ]),
                      ),
                    )}
                    {select("goal", "Покрытие из ранее накопленного", {
                      "": "Без цели",
                      ...Object.fromEntries(
                        d.goals.map((g: Obj) => [g.id, g.name]),
                      ),
                    })}
                    {f.goal && field("funded", "Из цели ₽")}
                    {field("cover", "Из лимита ₽")}{" "}
                    {preview && (
                      <button
                        type="button"
                        onClick={() =>
                          put(
                            "cover",
                            amount(
                              preview.items.find(
                                (i: Obj) => i.id === (f.id || "preview"),
                              )?.suggested,
                            ),
                          )
                        }
                      >
                        Использовать доступный лимит
                      </button>
                    )}
                    {line(
                      "Доступно по категории",
                      cats.find((c) => c.name === f.category)?.left || 0,
                    )}
                  </>
                )}
                {select("status", "Состояние", {
                  open: "Запланировано",
                  draft: "Черновик",
                  closed: "Закрыто",
                  cancelled: "Отменено",
                })}
                {preview && (
                  <div className="result">
                    {line(
                      "Сумма",
                      preview.items.find(
                        (i: Obj) => i.id === (f.id || "preview"),
                      )?.amount,
                    )}
                    {line("Сейчас свободно", d.free)}
                    {line("После изменения", preview.free)}
                  </div>
                )}
                {f.id && (f.left > 0 || missingIncome(f)) && (
                  <>
                    <details>
                      <summary>Перенести остаток в другой месяц</summary>
                      {field("newDate", "Новая дата", "date")}
                      {primary("Перенести", () =>
                        action(() =>
                          write("plan-items/" + f.id + "/move", {
                            date: f.newDate,
                          }),
                        ),
                      )}
                    </details>
                    <details>
                      <summary>Связать с операцией</summary>
                      {rows
                        .filter(
                          (t) =>
                            !t.item &&
                            t.kind ===
                              (f.kind === "income" ? "income" : "expense"),
                        )
                        .map((t) =>
                          line(t.name + " " + fmt(t.date), t.amount, () =>
                            action(() =>
                              write("plan-items/" + f.id + "/match", {
                                transaction: t.id,
                              }),
                            ),
                          ),
                        )}
                    </details>
                  </>
                )}
                {submit("Сохранить")}
              </>
            )}
            {modal === "Счёт" && (
              <>
                {field("name", "Название", "text", true)}
                {select("kind", "Тип", {
                  card: "Карта",
                  saving: "Накопительный",
                  cash: "Наличные",
                })}
                <div className="fields">
                  {field("date", "Начало", "date", true)}
                  {field("opening", "Начальный остаток ₽")}
                  {field("checked", "Дата сверки", "date")}
                  {field("bank_balance", "По данным банка ₽")}
                </div>
                {line(
                  "Разница последней сверки",
                  cash(d.balances.find((a: Obj) => a.id === f.id)?.difference),
                )}
                {submit("Сохранить")}
              </>
            )}
            {modal === "Цель" && (
              <>
                {field("name", "Название", "text", true)}
                <div className="fields">
                  {field("amount", "Стоимость ₽", "text", true)}
                  {field("allocated", "Выделено за всё время ₽")}
                  {field("start", "Начало", "month")}
                  {field("deadline", "Срок", "date")}
                  {field("priority", "Приоритет", "number")}
                  {select("account", "Счёт", {
                    "": "Любой",
                    ...accountOptions,
                  })}
                </div>
                {submit("Сохранить")}
              </>
            )}
            {modal === "Автокредит" && (
              <>
                {field("loan_end", "Месяц последнего взноса", "month")}
                <div className="fields">
                  {field("debt", "Остаток долга ₽")}
                  {field("last_payment", "Последний взнос ₽")}
                </div>
                {toggle("raised", "После кредита откладывать 60 000 ₽ в месяц")}
                <details>
                  <summary>Точный график взносов</summary>
                  <p>
                    Укажите все оставшиеся платежи. Последняя дата определит
                    месяц завершения кредита.
                  </p>
                  {f.payments.map((p: Obj, k: number) => (
                    <div className="installment" key={k}>
                      {["date", "amount"].map((x) => (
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
                                f.payments.map((r: Obj, j: number) =>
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
                            f.payments.filter((_: Obj, j: number) => k !== j),
                          )
                        }
                      >
                        <X size={18} />
                      </button>
                    </div>
                  ))}
                  {line("Добавить взнос", "+", () =>
                    put("payments", [
                      ...f.payments,
                      { date: "", amount: "30000" },
                    ]),
                  )}
                </details>
                {submit("Подтвердить график")}
              </>
            )}
            {modal === "Прогноз капитала" && (
              <>
                {[3, 6, 12].map((k) =>
                  line("Через " + k + " мес.", d.projection[k]),
                )}
                {line("Ранее накоплено", d.previous_capital)}
                <div className="timeline">
                  {d.timeline.map((r: Obj, i: number) => (
                    <div className="history" key={r.month}>
                      <b>
                        {monthName(r.month)}{" "}
                        {r.final_loan ? "· последний взнос" : ""}
                      </b>
                      <small>
                        Пополнение {cash(r.deposit)} · покупки{" "}
                        {cash(r.purchases)} · итог {cash(d.projection[i + 1])}
                      </small>
                    </div>
                  ))}
                </div>
                {!b.loan_end && (
                  <>
                    <p>
                      Оценка на год при увеличении цели до 60 000 ₽ после
                      кредита
                    </p>
                    {line("Ещё два взноса", d.two[12])}
                    {line("Ещё три взноса", d.three[12])}
                  </>
                )}
              </>
            )}
            {modal === "Бюджет" && (
              <>
                {planFields(plan)}
                {field("save_date", "Дата пополнения", "date")}
                {submit("Сохранить")}
              </>
            )}
            {modal === "Шаблон месяца" && (
              <>
                <p>
                  Применяется к новым месяцам. Для дат повторяется день месяца.
                </p>
                <details>
                  <summary>Настроить повторения</summary>
                  {b.schedules.items.map((i: Obj) =>
                    line(i.name, i.amount, () =>
                      open("Повторение", {
                        ...i,
                        amount: amount(i.amount),
                        list: i.dates.join(", "),
                        interval: i.interval || 1,
                        frequency: i.frequency || "monthly",
                      }),
                    ),
                  )}
                  {line("Новый платёж", "+", () =>
                    open("Повторение", {
                      kind: "bill",
                      frequency: "monthly",
                      interval: 1,
                      date: defaultDate,
                    }),
                  )}
                </details>
                {planFields(b.schedules)}
                {submit("Сохранить")}
              </>
            )}
            {modal === "Категоризация" && (
              <>
                {field("category", "Категория", "text", true)}
                {submit("Применить")}
              </>
            )}
            {modal === "Счета" && (
              <>
                {accounts.map((a, i) =>
                  row(
                    a.id,
                    Wallet,
                    a.name,
                    a.checked
                      ? "Сверка · " + fmt(a.checked)
                      : "Уточнить остаток",
                    d.balances[i].balance,
                    () => accountEdit(a),
                  ),
                )}
                {primary("Добавить счёт", () =>
                  open("Счёт", { kind: "cash", date: today }),
                )}
                {line("История импорта", "", () => open("История импорта"))}
              </>
            )}
            {modal === "Уведомления" && (
              <>
                {d.alerts.length ? (
                  <ul className="alert-list">
                    {d.alerts.map((v: string, i: number) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                ) : (
                  <p>Новых уведомлений нет</p>
                )}
                {line("Категории и уведомления", "", () =>
                  open("Настройки бюджета", {
                    ...prefs,
                    freshness: d.freshness,
                  }),
                )}
                {primary("Перейти к сверке", () => open("Сверка месяца"))}
              </>
            )}
            {modal === "Настройки бюджета" && (
              <>
                {select("favorite", "Основной счёт", {
                  "": "По умолчанию",
                  ...accountOptions,
                })}
                {field(
                  "freshness",
                  "Срок актуальности выписки в днях",
                  "number",
                  true,
                )}
                {field("extra", "Новые категории через запятую")}
                {Object.entries({
                  warn: "Предупреждать о тратах",
                  archived: "Архив категорий",
                }).map(([k, label]) => (
                  <details key={k}>
                    <summary>
                      {label} · {f[k].length}
                    </summary>
                    {d.category_names.map((n: string) => (
                      <label className="toggle" key={n}>
                        <input
                          type="checkbox"
                          checked={f[k].includes(n)}
                          onChange={(e) =>
                            put(
                              k,
                              e.target.checked
                                ? [...f[k], n]
                                : f[k].filter((x: string) => x !== n),
                            )
                          }
                        />
                        {n}
                      </label>
                    ))}
                  </details>
                ))}
                {submit("Сохранить")}
              </>
            )}
            {modal === "Журнал изменений" && (
              <>
                {journal.isLoading
                  ? "Загрузка…"
                  : journal.isError
                    ? "Не удалось получить журнал"
                    : journal.data?.length
                      ? journal.data.map((r: Obj, i: number) => {
                          const a = r.previous,
                            c = r.current_data;
                          return (
                            <div className="history" key={i}>
                              <small>
                                № {r.version} ·{" "}
                                {new Date(r.modified).toLocaleString("ru")}
                              </small>
                              <b>
                                {logLabels[r.section] ||
                                  (
                                    {
                                      events: "Событие",
                                      limits: "Лимит",
                                      loans: "Кредит",
                                      profiles: "Профиль",
                                    } as Obj
                                  )[r.section] ||
                                  r.section}{" "}
                                ·{" "}
                                {c?.name ||
                                  a?.name ||
                                  r.entity.split("/").at(0)}
                              </b>
                              <p>
                                {a == null
                                  ? "Добавлено"
                                  : c == null
                                    ? "Удалено"
                                    : "Изменено"}{" "}
                                {a?.amount != null && cash(a.amount)}{" "}
                                {a?.amount !== c?.amount && c?.amount != null
                                  ? " → " + cash(c.amount)
                                  : ""}{" "}
                                {a?.category !== c?.category && c?.category}
                              </p>
                            </div>
                          );
                        })
                      : "Записей пока нет"}
                <div className="pair">
                  {!!f.offset &&
                    line("Новее", "", () => put("offset", f.offset - 100))}
                  {journal.data?.length === 100 &&
                    line("Старее", "", () =>
                      put("offset", (f.offset || 0) + 100),
                    )}
                </div>
              </>
            )}
            {modal === "Повторение" && (
              <>
                {field("name", "Название", "text", true)}
                {field("merchant", "Описание для сверки")}
                <div className="fields">
                  {select("kind", "Тип", {
                    bill: "Платёж",
                    income: "Доход",
                    event: "Событие",
                  })}
                  {field("amount", "Сумма ₽", "text", true)}
                </div>
                {field("date", "Первая дата", "date")}
                <div className="pair">
                  {field("interval", "Интервал", "number")}
                  {select("frequency", "Повторять", {
                    monthly: "Месяц",
                    weekly: "Неделя",
                    daily: "День",
                  })}
                </div>
                <div className="pair">
                  {field("start", "С месяца", "month")}
                  {field("end", "По месяц", "month")}
                </div>
                {field(
                  "list",
                  "Или свои даты через запятую",
                  "text",
                  false,
                  "2027-01-03, 2027-02-05",
                )}
                {submit("Сохранить для новых месяцев")}
              </>
            )}
            {modal === "Маршрут" && (
              <>
                <div className="stages">
                  {f.lines.map((l: Obj, i: number) => (
                    <div key={i}>
                      <h3>Этап {i + 1}</h3>
                      {Object.entries({
                        date: "Дата",
                        name: "Описание",
                        category: "Категория",
                        amount: "Стоимость ₽",
                        cover: "Из лимита ₽",
                      }).map(([k, v]) => (
                        <label key={k}>
                          {v}
                          <input
                            type={k === "date" ? "date" : "text"}
                            list={k === "category" ? "categories" : undefined}
                            value={l[k]}
                            required
                            onChange={(e) => {
                              show(undefined);
                              put(
                                "lines",
                                f.lines.map((r: Obj, j: number) =>
                                  j === i ? { ...r, [k]: e.target.value } : r,
                                ),
                              );
                            }}
                          />
                        </label>
                      ))}
                      {f.lines.length > 1 &&
                        line("Убрать этап", "", () => {
                          show(undefined);
                          put(
                            "lines",
                            f.lines.filter((_: Obj, j: number) => i !== j),
                          );
                        })}
                    </div>
                  ))}
                </div>
                {line("Добавить этап", "+", () => {
                  show(undefined);
                  put("lines", [...f.lines, routeLine()]);
                })}
                {preview?.months?.map((x: Obj) =>
                  line(
                    monthName(x.month),
                    cash(x.before) + " → " + cash(x.after),
                  ),
                )}
                {preview
                  ? submit("Сохранить маршрут")
                  : primary("Рассчитать остаток", () =>
                      action(() => previewData("routes/preview", routeData())),
                    )}
              </>
            )}
            {modal === "Правила" && (
              <>
                {b.rules.map((r: Obj) =>
                  line(
                    (r.disabled ? "Отключено · " : "") + r.name,
                    r.category,
                    () => open("Правила", r),
                  ),
                )}
                {b.rules.length > 0 &&
                  line("Проверить историю", "", () =>
                    action(() => previewData("rules/preview", {})),
                  )}
                {preview?.changes &&
                  (preview.changes.length ? (
                    <>
                      {preview.changes.map((r: Obj) =>
                        line(
                          r.name + " · " + fmt(r.date),
                          r.before + " → " + r.category,
                        ),
                      )}
                      {primary("Применить изменения", () =>
                        action(() =>
                          write("rules/apply", {
                            ids: preview.changes.map((r: Obj) => r.id),
                          }),
                        ),
                      )}
                    </>
                  ) : (
                    <p>Нет изменений для открытых месяцев</p>
                  ))}
                {field("name", "Описание содержит", "text", true)}
                {field("category", "Категория", "text", true)}
                {select("account", "Счёт", { "": "Все", ...accountOptions })}
                {field("priority", "Приоритет (сначала меньший)", "number")}
                {toggle("exact", "Точное совпадение")}
                {toggle("disabled", "Отключить правило")}
                {f.id && line("Новое правило", "", () => open("Правила"))}
                {submit(f.id ? "Сохранить" : "Добавить правило")}
              </>
            )}

            {modal === "Выписка" &&
              (!batch ? (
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
                                profile_name: k.slice(f.account.length + 1),
                              })
                            }
                          >
                            {k.slice(f.account.length + 1)}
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
                      <p>
                        Итоги не сверены. Проверьте суммы перед применением.
                      </p>
                    )
                  )}
                  {batch.period && (
                    <h3>
                      {batch.period
                        .map((day: string) =>
                          day.split("-").reverse().join("."),
                        )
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
                      String(
                        batch.rows.filter(
                          (r: Obj) => !r.duplicate && !r.candidate,
                        ).length,
                      ),
                    )}
                  </div>
                  {line("Приход", batch.income)}
                  {line("Расход", batch.out)}
                  {line(
                    "Повторы",
                    String(batch.rows.filter((r: Obj) => r.duplicate).length),
                  )}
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
                      {batch.rows.slice(0, f.take || 100).map((r: Obj) => (
                        <div key={r.id}>
                          <small>
                            {r.page ? "стр. " + r.page : "№ " + r.line} ·{" "}
                            {fmt(r.date)} {r.time}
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
                      line("Ещё 100", "", () =>
                        put("take", (f.take || 100) + 100),
                      )}
                  </details>
                  {!batch.applied &&
                    batch.rows
                      .filter((r: Obj) => r.matches || r.transfers)
                      .map((r: Obj) => (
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
                            <option value="">Не связывать</option>
                            {r.matches?.map((t: Obj) => (
                              <option key={t.id} value={t.id}>
                                План · {t.name}
                              </option>
                            ))}
                            {r.transfers?.map((t: Obj) => (
                              <option key={t.id} value={t.id}>
                                Перевод · {acc(t.account)} · {t.name} ·{" "}
                                {fmt(t.date)}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                  {!batch.applied && !!batch.closed?.length && (
                    <>
                      <p>
                        Затронуты закрытые месяцы ·{" "}
                        {batch.closed.map(monthName).join(", ")}
                      </p>
                      {preview?.changes?.map((r: Obj) => (
                        <div key={r.month}>
                          <b>
                            {monthName(r.month)} · +{r.count}
                          </b>
                          {line(
                            "Расходы",
                            cash(r.before) + " → " + cash(r.after),
                          )}
                          {line(
                            "Сверх плана",
                            cash(r.old_free) + " → " + cash(r.free),
                          )}
                        </div>
                      ))}
                      {preview &&
                        toggle(
                          "reopen",
                          "Открыть затронутые месяцы и применить выписку",
                        )}
                    </>
                  )}
                  {!batch.applied &&
                    submit(
                      batch.closed?.length && !preview
                        ? "Проверить изменения"
                        : "Применить",
                    )}
                </>
              ))}
            {modal === "История импорта" && (
              <>
                {!d.imports.length && <p>Пока нет загруженных выписок</p>}
                {toggle(
                  "keep_edited",
                  "При отмене сохранить изменённые вручную операции",
                )}
                {d.imports.map((r: Obj) => (
                  <div key={r.id}>
                    {line(
                      acc(r.account) + " · " + fmt(r.created.slice(0, 10)),
                      r.count + " строк",
                    )}
                    {r.applied &&
                      primary(
                        "Отменить импорт",
                        () =>
                          confirm("Отменить этот импорт?") &&
                          action(() =>
                            write("imports/" + r.id + "/undo", {
                              keep_edited: !!f.keep_edited,
                            }),
                          ),
                      )}
                  </div>
                ))}
              </>
            )}
            {modal === "Прогноз по дням" && (
              <>
                <p>
                  Сначала списания, затем поступления. Накопления без даты
                  отнесены на конец месяца.
                </p>
                {dayRows.map((r) => (
                  <details key={r.date}>
                    <summary>
                      {fmt(r.date)} · {cash(r.balance)}
                    </summary>
                    {line("Списания", r.out)}
                    {line("Приход", r.income)}
                    {line("Минимум", cash(r.low))}
                    {r.warnings.map((w: Obj) =>
                      line(acc(w.account) + " · нехватка", w.missing),
                    )}
                  </details>
                ))}
              </>
            )}
            {modal === "Сверка месяца" && (
              <>
                {line("Ожидаемые доходы", d.expected)}
                {line("Проверить", String(rows.filter(review).length), () => {
                  close();
                  nav(1);
                  setScope("review");
                })}
                {line("Резервы", d.pending)}
                {line("К накоплению", d.forecast)}
                {items
                  .filter((i) => (i.overdue && i.left) || missingIncome(i))
                  .map(item)}
                {line(
                  "Переводы без второй стороны",
                  String(
                    rows.filter(
                      (t) => t.kind === "transfer" && !t.peer && !t.original,
                    ).length,
                  ),
                )}
                {!plan.closed &&
                  accounts.some((a) => a.kind === "saving") &&
                  d.saved < d.target &&
                  line(
                    "Подтвердить перевод в накопления",
                    d.target - d.saved,
                    () =>
                      tx({
                        kind: "transfer",
                        amount: d.saved - d.target,
                        peer: accounts.find((a) => a.kind === "saving")?.id,
                        category: "Накопления",
                      }),
                  )}
                {d.balances.map((a: Obj) =>
                  line(acc(a.id) + " · расхождение", cash(a.difference)),
                )}
                {primary(
                  plan.closed ? "Открыть для пересмотра" : "Закрыть месяц",
                  () =>
                    action(() =>
                      write(
                        "plans/" + m + "/" + (plan.closed ? "reopen" : "close"),
                      ),
                    ),
                )}
              </>
            )}
            {modal === "Отчёты" && (
              <>
                {m >= "2026-12" !== compare >= "2026-12" && (
                  <p>
                    С декабря 2026 года расходы на жильё и продукты относятся к
                    самостоятельной жизни.
                  </p>
                )}

                <label>
                  Сравнить с периодом
                  {cutoff ? " по " + Number(cutoff) + " число" : ""}
                  <input
                    type="month"
                    value={compare}
                    onChange={(e) => setCompare(e.target.value)}
                  />
                </label>
                {other.isError && <p>Период недоступен</p>}
                {other.isLoading && <p>Загрузка…</p>}
                {other.data && (
                  <div className="report">
                    <div>
                      <strong>Показатель</strong>
                      <strong>{monthName(m)}</strong>
                      <strong>{monthName(compare)}</strong>
                      <strong>Разница</strong>
                    </div>
                    {Object.entries({
                      received: "Получено",
                      gross: "Расходы",
                      average: "Средний чек",
                      result: "Итог",
                      saved: "Накопления",
                    }).map(([k, v]) => (
                      <div key={k}>
                        <span>{v}</span>
                        <b>{cash(d[k])}</b>
                        <span>{cash(other.data[k])}</span>
                        <span>{cash(d[k] - other.data[k])}</span>
                      </div>
                    ))}
                    {[
                      ...new Set([
                        ...Object.keys(d.spent),
                        ...Object.keys(other.data.spent),
                      ]),
                    ].map((k) => (
                      <button
                        type="button"
                        key={k}
                        onClick={() => {
                          close();
                          listing(k);
                        }}
                      >
                        <span>{k}</span>
                        <b>{cash(d.spent[k] || 0)}</b>
                        <span>{cash(other.data.spent[k] || 0)}</span>
                        <span>
                          {cash((d.spent[k] || 0) - (other.data.spent[k] || 0))}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <h3>Крупные покупки</h3>
                {rows
                  .filter((t) => t.kind === "expense")
                  .sort((a, b) => a.amount - b.amount)
                  .slice(0, 5)
                  .map((t) => line(t.name, t.amount, () => tx(t)))}
              </>
            )}
            {modal === "Реакции маскота" && (
              <>
                {buttons(
                  { classic: "Классика", manga: "Манга" },
                  art ? "manga" : "classic",
                  draw,
                )}
                <div className="fields">
                  {select("season", "Сезон", [
                    "Зима",
                    "Весна",
                    "Лето",
                    "Осень",
                  ])}
                  {select("time", "Время", ["Утро", "День", "Вечер", "Ночь"])}
                </div>
                <div className="gallery">
                  {moods.map((s, i) => (
                    <div key={s}>
                      <img alt="" src={src(i, f.season, f.time)} />
                      {s}
                    </div>
                  ))}
                </div>
                {primary("Автоматически", close)}
              </>
            )}
            {fail}
          </form>
        )}
      </dialog>
    </>,
  );
}
