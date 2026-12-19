"use client";
import { Bell, Route } from "lucide-react";
import React, { useEffect, useState, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
  ArrowDownLeft,
  ChevronDown,
} from "lucide-react";
import { api, ApiError, InvalidResponseError, saveChange } from "./api";
import { rub, cents } from "./money";
import type { Item, Row, Plan, Goal, Account, Category } from "./schema";
import { PaymentAlerts, usePayments } from "./Reminders";
import { BudgetBasics, guidedData, shortcuts } from "./BudgetBasics";
import { Analytics } from "./Analytics";
import { Today } from "./Today";
import { Operations } from "./Operations";
import { Planning } from "./Planning";
import { Goals } from "./Goals";
import { BalanceHistory, historyTitle } from "./BalanceHistory";
import { More, undoTitle, UndoDetails } from "./More";
import { ExpenseForm } from "./ExpenseForm";
import { ImportForm } from "./ImportForm";
import { expenseData, repeatTransaction } from "./expense";
import { upload } from "./imports";
import type { Batch, Draft, Preview } from "./models";
import { temporaryFailure, useDashboard, useHistory } from "./queries";
const titles = ["Сегодня", "Операции", "План", "Цели", "Ещё"],
  icons = [House, ArrowRightLeft, CalendarDays, Target, Ellipsis];
const moods = [
  "Всё по плану",
  "Экономия за неделю",
  "Доход поступил",
  "Близко к лимиту",
  "Перерасход",
  "Цель достигнута",
  "Сладких снов",
];
const types: Record<string, string> = {
  expense: "Расход",
  income: "Доход",
  transfer: "Перевод",
  refund: "Возврат",
  unknown: "На проверке",
};
function Logo() {
  return (
    <div className="logo">
      <svg
        width="26"
        height="32"
        viewBox="0 0 26 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M5 8V3h14v5l5 7v14H2V15z" fill="currentColor" />
        <path d="M5 8h14l-4 7H2m13 0v14" stroke="var(--bg)" strokeWidth="1.6" />
        <path
          d="M7 21q1.6 2 3.2 0"
          stroke="var(--bg)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path d="M5 8V3h14v5l5 7v14H2V15z" />
      </svg>
      Catyq
    </div>
  );
}
const query = new QueryClient();
const uid = () => crypto.randomUUID();
const fmt = (
  s: string | null | undefined,
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" },
) => (s ? new Date(s + "T12:00").toLocaleDateString("ru", opts) : "Без даты");
const monthName = (s: string) =>
  fmt(s + "-01", { month: "long", year: "numeric" }).replace(" г.", "");
const shift = (m: string, k: number) =>
  new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + k, 1))
    .toISOString()
    .slice(0, 7);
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
    [phase, setPhase] = useState(-1);
  const [tab, go] = useState(0),
    [month, setMonth] = useState(""),
    [modal, set] = useState(""),
    [f, setDraft] = useState<Draft>({}),
    [error, err] = useState(""),
    [busy, wait] = useState(false),
    [search, filter] = useState(""),
    [preview, show] = useState<Preview>(),
    [picked, pick] = useState<string[]>([]),
    [day, setDay] = useState(""),
    [weekAnchor, setWeekAnchor] = useState(""),
    [batch, setBatch] = useState<Batch>();
  const selectDay = (date: string) => {
    setDay(date);
    setWeekAnchor(date);
  };
  const [style, change] = useSetting("style", "manga"),
    [theme, paint] = useSetting("theme", "light"),
    [reminderMode, toggleReminders] = useSetting("payments", "off"),
    [privacy, hide] = useSetting("private", "off"),
    [motion, move] = useSetting("motion", "animate"),
    [drawing, draw] = useSetting("drawing", "auto");
  const dark = theme === "dark",
    manga = style === "manga",
    hidden = privacy === "on",
    art = drawing === "auto" ? manga : drawing === "manga";
  const dialog = useRef<HTMLDialogElement>(null),
    pendingWrite = useRef<{ fingerprint: string; key: string } | null>(null),
    revision = useRef(0);
  const dash = useDashboard(month);
  const refreshFailed = temporaryFailure(dash.error);
  const canDisplay = !dash.error || refreshFailed;
  const data = dash.data,
    report = data?.setup ? undefined : data,
    m = data?.month ?? "",
    today = report?.server_date || data?.today || "",
    rows = report?.rows ?? [],
    accounts = data?.book.accounts ?? [],
    items = report?.items ?? [],
    cats = report?.categories ?? [];
  const due = usePayments(
    dash.error ? undefined : report,
    reminderMode === "on",
  );
  const alertCount = due.length + (report?.alerts.length ?? 0);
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
  // A slow preview must never validate a newer draft or another dialog.
  const draftVersion = useRef(0);
  const form = (next: React.SetStateAction<Draft>) => {
    draftVersion.current++;
    setDraft(next);
  };
  const previewData = async (path: string, payload: unknown, month = m) => {
    const version = draftVersion.current;
    const result = await api<Preview>(path + "?month=" + month, {
      version: data?.setup ? data.version : revision.current,
      data: payload,
    });
    if (version === draftVersion.current) show(result);
  };
  const put = (k: string, v: unknown) => {
    if (
      data?.setup ||
      shortcuts.includes(modal) ||
      modal === "Сверка счетов" ||
      modal === "Бюджет"
    )
      show(undefined);
    form((old) => ({
      ...old,
      [k]: v,
      ...((modal === "Операция" ||
        modal === "Досрочное погашение" ||
        modal === "Расход из резерва") &&
      (k === "account" || k === "date")
        ? { alreadyIncluded: false }
        : {}),
      ...(modal === "Сверка счетов" && k === "date" ? { included: {} } : {}),
    }));
  };
  const cash = (v: number | null | undefined) =>
    hidden ? "••••" : v == null ? "Неизвестно" : rub(v);
  const amount = (n: number | null | undefined) =>
    n == null ? "" : String(n / 100).replace(".", ",");
  const acc = (id?: string) =>
    accounts.find((a) => a.id === id)?.name || "Без счёта";
  const prefs = data?.book.preferences,
    names: string[] = (report?.category_names || []).filter(
      (k: string) => !prefs?.archived?.includes(k),
    );
  const journal = useHistory(data?.version, f.offset, modal, hidden);
  const open = (s: string, data: Draft = {}) => {
    revision.current = dash.data?.version ?? 0;
    err("");
    form(data);
    show(undefined);
    set(s);
    setManualCategory(false);
    dialog.current?.scrollTo(0, 0);
  };
  const close = () => {
    pendingWrite.current = null;
    set("");
    err("");
    setBatch(undefined);
    form({});
  };
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal, canDisplay]);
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
    if (dash.error instanceof ApiError && dash.error.status === 401) {
      query.removeQueries({ type: "inactive" });
      // Discard the active report too, before a later failed refresh can reuse it.
      if (data)
        void query.resetQueries({
          queryKey: ["dashboard", month],
          exact: true,
        });
      close();
      show(undefined);
    }
  }, [dash.error, data, month]);
  const setStyle = (s: string) => {
    change(s);
    draw("auto");
  };
  const action = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    wait(true);
    err("");
    try {
      await fn();
    } catch (e) {
      err(e instanceof Error ? e.message : "Ошибка запроса");
      if (e instanceof ApiError && e.status === 401 && data?.version != null)
        location.reload();
      if (e instanceof ApiError && e.status === 409) await dash.refetch();
    } finally {
      wait(false);
    }
  };
  const write = async (path: string, data: unknown = {}, method = "POST") => {
    const url = path + "?month=" + m;
    const body = {
      version: modal ? revision.current : (dash.data?.version ?? 0),
      data,
    };
    const fingerprint = JSON.stringify([method, url, body]);
    if (pendingWrite.current?.fingerprint !== fingerprint)
      pendingWrite.current = { fingerprint, key: uid() };
    await saveChange(url, body, method, pendingWrite.current.key);
    close();
    setSelecting(false);
    pick([]);
    await query.invalidateQueries();
    if (path === "setup") window.scrollTo(0, 0);
  };
  const input = (form: Draft, key: string) =>
    form[key] == null ? undefined : String(form[key]);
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
        value={
          input(f, k) ??
          (data?.setup && k === "start"
            ? today
            : data?.setup && k.startsWith("date")
              ? data.plan.items.find((i) => "date" + i.id === k)?.date || ""
              : "")
        }
        inputMode={
          type === "text" && /₽|км|литр|л\/100/.test(label)
            ? "decimal"
            : undefined
        }
        onChange={(e) => put(k, e.target.value)}
      />
    </label>
  );
  const select = (
    k: string,
    label: string,
    options: Record<string, string> | string[],
  ) => (
    <label>
      {label}
      <select
        value={input(f, k) ?? ""}
        onChange={(e) => put(k, e.target.value)}
      >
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
  const buttons = (
    o: Record<string, string>,
    v: string | undefined,
    fn: (x: string) => void,
  ) => (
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
  const line = (
    s: string,
    n: number | string | null | undefined,
    fn?: () => void,
  ) => (
    <button type="button" key={s} className="line" disabled={!fn} onClick={fn}>
      <span>{s}</span>
      <b>{typeof n === "number" || n == null ? cash(n) : n}</b>
      {fn && <ChevronRight size={16} />}
    </button>
  );
  const artwork = (index: number) =>
    motion !== "hide" &&
    manga && (
      <img
        className="panel"
        data-scene={index}
        alt=""
        src={"/m" + index + ".webp"}
      />
    );
  const icon = (name: string) =>
    name === "Продукты"
      ? ShoppingBasket
      : name === "Топливо"
        ? Fuel
        : name === "Парковки"
          ? CircleParking
          : name === "net" || /интернет|связь/i.test(name)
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
    Icon: typeof House,
    name: string,
    sub: string,
    n: number | string | null | undefined,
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
        const data = eventData();
        if (!data.name) data.name = "Событие";
        const r = await api<Preview>("scenarios/preview?month=" + m, {
          version: revision.current,
          data,
        });
        if (active) {
          show(r);
          err("");
        }
      } catch (e) {
        if (active) err(e instanceof Error ? e.message : "Ошибка запроса");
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
      !data?.plan ||
      data?.setup ||
      !today?.startsWith(m) ||
      report?.stale ||
      report?.mood === 4 ||
      report?.mood === 6 ||
      document.hidden
    )
      return;
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>;
    const load = setTimeout(
      () =>
        api<{ mood: number | null }>("reactions/claim", {})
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
  }, [
    tab,
    hidden,
    motion,
    m,
    dash.data?.version ?? 0,
    report?.mood,
    report?.stale,
  ]);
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
  if (!data || !canDisplay)
    return shell(
      <main className="welcome">
        <div className="login">
          <div className="cover">
            <Logo />
            {artwork(0)}
          </div>
          {dash.isLoading ? (
            "Загрузка…"
          ) : dash.error instanceof ApiError && dash.error.status === 401 ? (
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
              {fail || (
                <p role="alert">
                  {dash.error instanceof InvalidResponseError ||
                  dash.error instanceof SyntaxError
                    ? "Не удалось прочитать данные бюджета. Проверьте, что сервер и веб-приложение обновлены вместе."
                    : dash.error instanceof ApiError
                      ? dash.error.message
                      : "Нет подключения к серверу"}
                </p>
              )}
              {primary("Повторить", () => dash.refetch())}
            </>
          )}
        </div>
      </main>,
    );
  const d = data,
    b = d.book,
    plan = d.plan;
  const refreshNotice = refreshFailed && (
    <p role="alert">
      Не удалось обновить бюджет. Показаны последние загруженные данные.{" "}
      <button
        type="button"
        className="outline"
        disabled={dash.isFetching}
        onClick={() => dash.refetch()}
      >
        Повторить
      </button>
    </p>
  );
  const planFields = (p: Plan) => (
    <>
      {p.items.map((i) => (
        <React.Fragment key={i.id}>
          <div className="pair plan-entry">
            {field(i.id, i.name + " ₽", "text", false, amount(i.amount))}
            {field("date" + i.id, "Дата", "date")}
          </div>
          {d.setup &&
            toggle(
              "done." + i.id,
              i.kind === "income"
                ? "Уже входит в остаток"
                : "Уже оплачено до начала учёта",
            )}
        </React.Fragment>
      ))}
      {p.items.some((i) => i.id === "salary") &&
        !p.items.some((i) => i.id === "advance") && (
          <details>
            <summary>Разделить зарплату</summary>
            {field("advanceAmount", "Аванс из зарплаты ₽")}
            {field("advanceDate", "Дата аванса", "date")}
          </details>
        )}
      <h3>
        {d.setup && (f.start || today).slice(8) !== "01"
          ? "Остатки лимитов до конца месяца"
          : "Лимиты"}
      </h3>
      <div className="fields">
        {Object.keys(p.limits).map((k) =>
          field(k, k + " ₽", "text", false, amount(p.limits[k])),
        )}
        {field("target", "Накопления ₽", "text", false, amount(p.target))}
      </div>
      {d.setup && (f.start || today).slice(8) !== "01" && (
        <details>
          <summary>Лимиты на полные месяцы</summary>
          <p>Если оставить пустыми, повторятся суммы первого месяца.</p>
          {Object.keys(p.limits).map((k) =>
            field("full." + k, k + " на месяц ₽"),
          )}
        </details>
      )}
    </>
  );
  const makePlan = (p: Plan) => ({
    ...p,
    items: p.items.flatMap((i) => {
      const advance = i.id === "salary" ? cents(f.advanceAmount) : 0;
      const total = cents(input(f, i.id) ?? amount(i.amount));
      if (advance < 0 || advance > total)
        throw Error("Аванс превышает зарплату");
      return [
        {
          ...i,
          date: (f["date" + i.id] ?? i.date) || null,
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
      Object.keys(p.limits).map((k) => [
        k,
        cents(input(f, k) ?? amount(p.limits[k])),
      ]),
    ),
    target: cents(f.target ?? amount(p.target)),
  });
  const resultLines = (v: Preview) => (
    <div className="result" aria-live="polite">
      {v.day_budget ? (
        <>
          {line("Доступно сейчас", v.day_budget.available)}
          {line("Ожидается", v.day_budget.expected)}
          {line(
            v.salary ? "До зарплаты " + fmt(v.salary) : "До конца месяца",
            v.day_budget.days + " дн.",
          )}
          {line("Лимит дня", v.day_budget.limit)}
          {line("Осталось сегодня", v.day_budget.remaining)}
          {line("Останется с резервом", v.day_budget.projected)}
          {v.day_budget.events.map((e) =>
            line(e.name + " · " + fmt(e.date), e.amount),
          )}
        </>
      ) : (
        <p>Укажите хотя бы один остаток.</p>
      )}
      {line("До конца месяца", v.forecast)}
      {line("В день до конца месяца", v.daily)}
      {line("Лимиты до конца месяца", v.variable)}
      {line("Сверх плана", v.free)}
    </div>
  );
  const quick = phase === -1;
  const changePhase = (next: number) => {
    draftVersion.current++;
    show(undefined);
    err("");
    setPhase(next);
    window.scrollTo(0, 0);
  };
  if (d.setup)
    return shell(
      <main className="welcome">
        <form
          className="setup"
          onSubmit={(e) => {
            e.preventDefault();
            if (phase === 0) {
              changePhase(1);
              return;
            }
            action(async () => {
              if (quick && !f.t?.toString().trim())
                throw Error(
                  "Введите остаток на карте. Для пустого счёта укажите 0.",
                );
              const start = quick ? today : f.start || today;
              const schedules = quick ? { ...plan } : makePlan(plan);
              const accounts = [
                ["t", "Основная карта", "card"],
                ...(!f.partial ? [["s", "Вторая карта", "card"]] : []),
                ["save", "Накопительный счёт", "saving"],
                ["cash", "Наличные", "cash"],
              ]
                .filter(
                  ([id]) =>
                    !quick || id === "t" || (id === "save" && !!f.quickSavings),
                )
                .map(([id, name, kind]) => {
                  const value =
                    quick && id === "save"
                      ? input(f, "quickSavings")
                      : input(f, id);
                  const opening = value ? cents(value) : null;
                  return {
                    id,
                    name,
                    kind,
                    date: start,
                    opening,
                    checked: opening == null ? null : start,
                    bank_balance: opening,
                  };
                });
              const first_plan = {
                ...schedules,
                limits_since: start,
                items: schedules.items.map((i) => ({
                  ...i,
                  status: !quick && f["done." + i.id] ? "included" : "open",
                })),
              };
              schedules.limits = Object.fromEntries(
                Object.entries(schedules.limits).map(([k, n]) => [
                  k,
                  !quick && f["full." + k] ? cents(input(f, "full." + k)) : n,
                ]),
              );
              const data = {
                start,
                accounts,
                zone: quick ? "Europe/Moscow" : f.zone || "Europe/Moscow",
                partial: !quick && !!f.partial,
                reserve_account:
                  quick && f.quickSavings && cents(f.reserve) > 0 ? "save" : "",
                schedules,
                first_plan,
                reserve: cents(f.reserve),
              };
              if (!preview)
                return previewData("setup/preview", data, start.slice(0, 7));
              await write("setup", data);
            });
          }}
        >
          <div className="cover">
            <Logo />
            {artwork(0)}
          </div>
          {refreshNotice}
          {quick ? (
            <div className="quick-start">
              <h2>Сколько денег сейчас?</h2>
              <p>
                Введите полные остатки из банка на сегодня, {fmt(today)} по
                Москве. Уже полученную зарплату повторно вносить не нужно.
              </p>
              {field("t", "Основная карта ₽", "text", true, "0,00")}
              {field(
                "quickSavings",
                "Накопительный счёт ₽",
                "text",
                false,
                "Если есть, вся сумма",
              )}
              {field(
                "reserve",
                "Оставить в резерве ₽",
                "text",
                false,
                "Необязательно",
              )}
              <small>
                На накопительном 80 000 ₽, из них 50 000 ₽ отложены? Введите 80
                000 на счёте и 50 000 в резерве. Позже можно разделить резерв на
                подушку, покупки и другие цели.
              </small>
              {preview?.day_budget && (
                <div className="start-preview" aria-live="polite">
                  <span>Лимит на сегодня</span>
                  <em>{cash(preview.day_budget.remaining)}</em>
                  <span>
                    Доступно на {preview.day_budget.days} дн. ·{" "}
                    {cash(preview.day_budget.available)}
                  </span>
                  {preview.day_budget.available < 0 && (
                    <strong>Резерв больше суммы на счетах</strong>
                  )}
                </div>
              )}
              {primary(preview ? "Создать бюджет" : "Рассчитать лимит")}
              <button
                type="button"
                className="setup-mode"
                onClick={() => changePhase(0)}
              >
                Подробная настройка <ChevronRight size={17} />
              </button>
              <small>Другие счета, зарплата, платежи и часовой пояс</small>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="setup-mode"
                onClick={() => changePhase(-1)}
              >
                <ChevronLeft size={17} />
                Быстрый старт
              </button>
              <div className="steps">
                {["Счета", "Бюджет"].map((x, i) => (
                  <button
                    type="button"
                    key={x}
                    aria-current={i === phase ? "step" : undefined}
                    onClick={() => changePhase(i)}
                  >
                    {i + 1}. {x}
                  </button>
                ))}
              </div>
              {phase === 0 ? (
                <>
                  <h2>Остатки на дату сверки</h2>
                  <p>
                    Введите суммы из банка. Ноль означает пустой счёт.
                    Неизвестный остаток оставьте пустым.
                  </p>
                  <div className="pair">
                    {field("start", "Дата сверки", "date", true)}
                    {field(
                      "zone",
                      "Часовой пояс",
                      "text",
                      false,
                      "Europe/Moscow",
                    )}
                  </div>
                  {toggle("partial", "Только основная карта")}
                  <div className="pair">
                    {field("t", "Основная карта ₽")}
                    {!f.partial && field("s", "Вторая карта ₽")}
                  </div>
                  <div className="pair">
                    {field("save", "Накопительный счёт ₽")}
                    {field("cash", "Наличные ₽")}
                  </div>
                  {field("reserve", "Оставить в резерве ₽")}
                  <small>
                    Эту сумму Catyq исключит из повседневных расходов. Резерв
                    сохранится в следующем месяце.
                  </small>
                  {primary("Перейти к бюджету →")}
                </>
              ) : (
                <>
                  <h2>План на первый месяц</h2>
                  <p>
                    Проверьте прошедшие платежи и поступления. Галочки действуют
                    только в первом месяце. Пустая сумма не влияет на прогноз.
                  </p>
                  <p>
                    Укажите ожидаемые выплаты по отдельности. Поля с нулевой
                    суммой можно пропустить. Эти изменения касаются выбранного
                    месяца.
                  </p>
                  {planFields(plan)}
                  {preview && (
                    <>
                      <h3>Проверьте остатки</h3>
                      {preview.balances?.map((a) =>
                        line(
                          (
                            {
                              t: "Основная карта",
                              s: "Вторая карта",
                              save: "Накопительный счёт",
                              cash: "Наличные",
                            } as Record<string, string>
                          )[a.id],
                          a.balance,
                        ),
                      )}
                      {resultLines(preview)}
                    </>
                  )}
                  {primary(preview ? "Создать бюджет" : "Проверить расчёт")}
                </>
              )}
            </>
          )}
          {fail}
        </form>
      </main>,
    );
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
  const missingIncome = (i: Item) =>
    i.kind === "income" &&
    i.overdue &&
    !["closed", "cancelled", "draft"].includes(i.status ?? "");
  const recordItem = (i: Item) =>
    tx({
      name: i.name,
      date: defaultDate,
      kind: i.kind === "income" ? "income" : "expense",
      amount:
        i.kind === "income"
          ? (items.find((x) => x.id === i.id)?.amount || 0) - i.fact
          : -i.left,
      item: i.id,
      category: i.category || i.name,
      account: i.account || card,
    });
  const item = (i: Item) =>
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
            : i.status === "included"
              ? " · учтено в остатке"
              : i.status === "cancelled"
                ? " · отменено"
                : i.status === "draft"
                  ? " · черновик"
                  : ""),
      missingIncome(i) ? i.amount - i.fact : i.left || i.fact || i.amount,
      () => event(i),
      undefined,
      missingIncome(i) || (i.overdue && !!i.left),
    );
  const currentItem = items.find((i) => i.id === f.id);
  const pending = items.filter((i) => i.left && i.kind !== "income");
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
  const savings = (
    <>
      <h2>Накопления</h2>
      {line("Цель месяца", d.target, () => editPlan(plan, "Бюджет"))}
      {line("Чистые переводы", d.saved, () => listing("Перевод"))}
      {line("В резерве", d.reserve, calc)}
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
  const dayRows = d.flow,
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
  const currentMonth = today.startsWith(m);
  const pastMonth = m < today.slice(0, 7);
  const q = d.day_budget;
  const headline = cash(pastMonth ? d.result : q?.remaining);
  const visit = (id: string, date: string) => {
    const target = date.slice(0, 7);
    const local = items.find((i) => i.id === id);
    if (target === m && local) return event(local);
    close();
    setMonth(target === today.slice(0, 7) ? "" : target);
    nav(2);
    selectDay(date);
  };
  const partialNotice = (d.partial_month || b.partial) && (
    <p className="partial">
      {b.partial ? "Учтён только основной счёт. " : ""}Неполный месяц. В отчёте
      только записанные операции.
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
        ...(t.parts || []).map((a) => a.category),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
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
  const routeData = () => ({
    lines: (f.lines ?? []).map((l) => ({
      ...l,
      status: "open",
      cover: cents(l.cover),
      amount: cents(l.amount),
    })),
  });
  // Closed months have a frozen set of balances, while the account list is live.
  const balances = new Map(d.balances.map((a) => [a.id, a.balance]));
  const controls = {
    balance: (id: string) => balances.get(id),
    cash,
    fmt,
    monthName,
    line,
    open,
    row,
    primary,
    buttons,
    artwork,
    acc,
    amount,
  };
  const fields = { f, form, put, select, field, toggle, submit };
  const logLabels: Record<string, string> = {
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
          <div className="topbar">
            <Logo />
            <button
              className="month-toggle mobile"
              popoverTarget="pick-month"
              aria-label={"Выбрать месяц · " + monthName(m)}
            >
              {currentMonth ? fmt(m + "-01", { month: "long" }) : monthName(m)}{" "}
              <ChevronDown size={15} />
            </button>
            <div popover="auto" id="pick-month">
              {monthPicker}
              <button
                className="line"
                onClick={(e) => {
                  e.currentTarget.parentElement?.hidePopover();
                  openImport();
                }}
              >
                <Upload size={18} /> Выписка
              </button>
            </div>
            <nav aria-label="Разделы">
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
            <div className="quick-actions">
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
              {tab === 0 && (
                <div className="bankstrip">
                  <button
                    className="square bell"
                    aria-label={
                      hidden || !alertCount
                        ? "Уведомления"
                        : "Уведомления · " + alertCount
                    }
                    onClick={() => open("Уведомления")}
                  >
                    <Bell size={21} />
                    {!hidden && !!alertCount && <i />}
                  </button>
                </div>
              )}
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
            </div>
          </div>
        </aside>
        <main>
          <header className={tab === 0 ? "desktop" : ""}>
            <h1>{titles[tab]}</h1>
            <div className="desktop">{monthPicker}</div>
            <button className="import desktop" onClick={openImport}>
              <Upload size={18} /> Выписка
              {tab === 0 && <span>{importStatus}</span>}
            </button>
          </header>
          {!modal && refreshNotice}
          {plan.closed && (
            <button className="notice" onClick={() => open("Сверка месяца")}>
              Месяц закрыт · {d.as_of && fmt(d.as_of)} · Пересмотреть{" "}
              <ChevronRight />
            </button>
          )}
          {tab === 0 && d.stale && (
            <button className="notice stale-notice" onClick={openImport}>
              Данные устарели · Обновить выписку <ChevronRight size={16} />
            </button>
          )}
          {(tab === 1 || tab === 4) && partialNotice}
          {tab === 0 && (
            <Today
              {...{
                d,
                motion,
                art,
                calc,
                pastMonth,
                currentMonth,
                visit,
                headline,
                hidden,

                gallery,
                moods,
                mood,
                src,
                reaction,
                items,
                event,
                nav,
                pending,
                item,
                editPlan,
                plan,
                cats,
                category,
                accounts,
                accountEdit,
                listing,
                controls,
              }}
            />
          )}
          {tab === 1 && (
            <Operations
              {...{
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
              }}
            />
          )}
          {tab === 2 && (
            <Planning
              {...{
                calendar,
                items,
                today,
                day,
                selectDay,
                offset,
                setDay,
                hidden,
                d,
                event,
                defaultDate,
                routeLine,
                editPlan,
                plan,
                pending,
                fieldCalendar,
                item,
                controls,
              }}
            />
          )}
          {tab === 3 && (
            <Goals
              {...{
                d,
                range,
                setRange,
                hidden,
                points,
                timeline,
                b,
                goal,
                savings,
                controls,
              }}
            />
          )}
          {tab === 4 && (
            <More
              {...{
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
              }}
            />
          )}
          <div className="mobile">
            <div className="pair">
              <button onClick={openImport}>
                <Upload size={17} /> Выписка · {importStatus}
              </button>
            </div>
          </div>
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
        {modal && refreshNotice}
        {hidden && !["Реакции маскота"].includes(modal) ? (
          primary("Показать суммы", () => hide("off"))
        ) : (
          <form
            key={modal}
            onSubmit={(e) => {
              e.preventDefault();
              action(async () => {
                if (shortcuts.includes(modal)) {
                  const request = guidedData(modal, f);
                  if (!preview)
                    return previewData(
                      request.path === "events"
                        ? "scenarios/preview"
                        : request.path + "/preview",
                      request.data,
                    );
                  return write(request.path, request.data);
                }
                switch (modal) {
                  case undoTitle:
                    if (!d.undo || f.undoVersion !== d.version)
                      throw Error("Бюджет изменился. Откройте отмену заново.");
                    return write("undo");
                  case "Операция": {
                    const data = expenseData(f, rows);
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
                  case "Сверка счетов":
                    if (!preview)
                      return previewData("reconcile/preview", reconcileData());
                    return write("reconcile", reconcileData());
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
                        priority: Number(f.priority) || 0,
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
                      payments: (f.payments ?? []).map((p) => ({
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
                      freshness: Number(f.freshness),
                      categories: [
                        ...new Set([
                          ...(f.categories ?? []),
                          ...(f.extra || "")
                            .split(",")
                            .map((x: string) => x.trim())
                            .filter(Boolean),
                        ]),
                      ],
                    });
                  case "Маршрут":
                    if (!preview)
                      return previewData("routes/preview", routeData());
                    return write("routes", routeData());
                  case "Повторение":
                    return write("schedules", {
                      ...b.schedules,
                      items: [
                        ...b.schedules.items.filter((i) => i.id !== f.id),
                        {
                          ...f,
                          id: f.id || uid(),
                          amount: cents(f.amount),
                          funded: cents(f.funded),
                          cover: cents(f.cover),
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
                    if (!preview)
                      return previewData("budget/preview", {
                        ...makePlan(plan),
                        save_date: f.save_date || null,
                      });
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
                        after_check: f.after || {},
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
                    const version = draftVersion.current;
                    const result = await upload(f, pdfImport);
                    if (version === draftVersion.current) setBatch(result);
                    return;
                  }
                }
              });
            }}
          >
            <BudgetBasics
              card={card}
              modal={modal}
              d={d}
              fields={fields}
              controls={controls}
              preview={preview}
              tx={tx}
              visit={visit}
              plan={() => editPlan(b.schedules, "Шаблон месяца")}
              loan={() =>
                open("Автокредит", {
                  ...b,
                  reserve: amount(b.reserve),
                  payments: b.loan_payments.map((p) => ({
                    ...p,
                    amount: amount(p.amount),
                  })),
                  debt: amount(b.debt),
                  last_payment: amount(b.last_payment),
                })
              }
            />
            {modal === "Как посчитано" && (
              <>
                <div className="calculation">
                  <span>
                    {pastMonth
                      ? "Итог месяца"
                      : currentMonth
                        ? "Осталось на сегодня"
                        : "В день по плану"}
                  </span>
                  <em>{headline}</em>
                  <p>
                    {pastMonth
                      ? "Из поступлений вычли расходы за месяц."
                      : q
                        ? (d.salary
                            ? "До зарплаты " + fmt(d.salary)
                            : "До конца месяца") +
                          " · " +
                          q.days +
                          " дн."
                        : "Сверьте счета для расчёта."}
                  </p>
                </div>
                {partialNotice}
                {pastMonth ? (
                  <>
                    {line("Уже получено", d.received, () => {
                      close();
                      listing("Доход");
                    })}
                    {line("Потрачено", d.gross, () => {
                      close();
                      nav(1);
                    })}
                  </>
                ) : (
                  <>
                    {line("Всего на счетах", d.total, () => open("Счета"))}
                    {accounts.map((a) =>
                      line(a.name, cash(controls.balance(a.id)), () =>
                        accountEdit(a),
                      ),
                    )}
                    {line("Резерв", d.reserve, () =>
                      open("Сверка счетов", {
                        date: today,
                        reserve: amount(b.reserve),
                      }),
                    )}
                    {line("Из него по целям", d.allocated, () => {
                      close();
                      nav(3);
                    })}
                    {d.unassigned < 0 && (
                      <small>
                        По целям распределено на {cash(-d.unassigned)} больше,
                        чем в резерве.
                      </small>
                    )}
                    {q && (
                      <>
                        <small>
                          Резерв не участвует в ежедневных расходах.
                        </small>
                        {line("После резерва", q.after_reserve, () =>
                          open("Счета"),
                        )}
                        {line("Уже исключено на платежи", q.pending, () =>
                          editPlan(plan, "Бюджет"),
                        )}
                        {q.events
                          .filter((e) => e.amount < 0)
                          .map((e) =>
                            line(e.name + " · " + fmt(e.date), e.amount, () =>
                              visit(e.id, e.date),
                            ),
                          )}
                        {line("Доступно сейчас", q.available, () =>
                          open("Прогноз по дням"),
                        )}
                        {line("Ещё не поступило", q.expected, () =>
                          open("Прогноз по дням"),
                        )}
                        {q.events
                          .filter((e) => e.amount > 0)
                          .map((e) =>
                            line(e.name + " · " + fmt(e.date), e.amount, () =>
                              visit(e.id, e.date),
                            ),
                          )}
                        {d.salary && (
                          <small>
                            Следующая зарплата не входит в текущий бюджет.
                          </small>
                        )}
                        {line("Бюджет сейчас", q.balance, () =>
                          open("Прогноз по дням"),
                        )}
                        <h3>Сегодня</h3>
                        {line("Возвращаем траты дня в расчёт", q.spent, () => {
                          close();
                          nav(1);
                        })}
                        {line("На начало дня", q.opening, () =>
                          open("Прогноз по дням"),
                        )}
                        <p>
                          {cash(q.opening)} ÷ {q.days} дн. = {cash(q.guide)} в
                          день. Округляем вниз до копейки.
                        </p>
                        {!hidden && q.risk && (
                          <p>
                            До поступления {fmt(q.risk.date)} может не хватить{" "}
                            {cash(q.risk.amount)}. Лимит учитывает порядок
                            платежей.
                          </p>
                        )}
                        {line("Дневной лимит", q.limit, () =>
                          open("Прогноз по дням"),
                        )}
                        {line("Потрачено сегодня", q.spent, () => {
                          close();
                          nav(1);
                        })}
                        {rows
                          .filter(
                            (t) =>
                              t.date === today &&
                              !t.from_reserve &&
                              ["expense", "refund"].includes(t.kind),
                          )
                          .map((t) => (
                            <React.Fragment key={t.id}>
                              {line(t.name, t.amount, () => tx(t))}
                            </React.Fragment>
                          ))}
                        {line("Осталось сегодня", q.remaining, () => {
                          close();
                          nav(1);
                        })}
                        {!hidden &&
                          q.over > 0 &&
                          line("Превышение", q.over, () => {
                            close();
                            nav(1);
                          })}
                        {line("Без поступлений в день", q.without_income, () =>
                          open("Прогноз по дням"),
                        )}
                        {q.tomorrow != null &&
                          line(
                            "Завтра, если больше не тратить",
                            q.tomorrow,
                            () => open("Прогноз по дням"),
                          )}
                        <small>
                          Неиспользованные сегодня деньги распределятся на
                          оставшиеся дни.
                        </small>
                      </>
                    )}
                    <h3>Календарный месяц</h3>
                    {line("В день до конца месяца", d.daily, () =>
                      editPlan(plan, "Бюджет"),
                    )}
                    {line("До конца месяца", d.forecast, () =>
                      open("Прогноз по дням"),
                    )}
                    {line("Лимиты до конца месяца", d.variable, () =>
                      editPlan(plan, "Бюджет"),
                    )}
                    {cats.map((c) =>
                      line(c.name, c.left, () => editPlan(plan, "Бюджет")),
                    )}
                    {line("Сверх плана", d.free, () =>
                      editPlan(plan, "Бюджет"),
                    )}
                    <small>
                      Траты по категориям уже входят в дневной ориентир.
                    </small>
                  </>
                )}
              </>
            )}
            {modal === "Операция" && (
              <ExpenseForm
                {...{
                  setManualCategory,
                  types,
                  manualCategory,
                  today,
                  items,
                  accountOptions,
                  rows,
                  transferOptions,
                  action,
                  write,
                  d,
                  cats,
                  recent,
                  names,
                  fields,
                  controls,
                }}
              />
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
                {f.id &&
                  currentItem &&
                  (currentItem.left > 0 || missingIncome(currentItem)) && (
                    <button
                      type="button"
                      className="notice"
                      onClick={() => recordItem(currentItem)}
                    >
                      <Check size={18} />
                      {f.kind === "income"
                        ? "Подтвердить поступление"
                        : "Записать оплату"}{" "}
                      ·{" "}
                      {cash(
                        (items.find((i) => i.id === f.id)?.amount || 0) -
                          currentItem.fact,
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
                      ...Object.fromEntries(d.goals.map((g) => [g.id, g.name])),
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
                              preview.items?.find(
                                (i) => i.id === (f.id || "preview"),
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
                  included:
                    f.kind === "income"
                      ? "Уже входит в остаток"
                      : "Уже оплачено до начала учёта",
                  draft: "Черновик",
                  closed: "Закрыто",
                  cancelled: "Отменено",
                })}
                {preview && (
                  <div className="result">
                    {line(
                      "Сумма",
                      preview.items?.find((i) => i.id === (f.id || "preview"))
                        ?.amount,
                    )}
                    {line("Сейчас свободно", d.free)}
                    {line("После изменения", preview.free)}
                    {line("До конца месяца", preview.forecast)}
                    {line("Осталось сегодня", preview.day_budget?.remaining)}
                  </div>
                )}
                {f.id &&
                  currentItem &&
                  (currentItem.left > 0 || missingIncome(currentItem)) && (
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
                        {toggle("finalMatch", "Окончательный расчёт")}
                        {rows
                          .filter(
                            (t) =>
                              !t.item &&
                              (f.kind === "income"
                                ? ["income", "unknown"].includes(t.kind)
                                : t.kind === "expense"),
                          )
                          .map((t) =>
                            line(t.name + " " + fmt(t.date), t.amount, () =>
                              action(() =>
                                write("plan-items/" + f.id + "/match", {
                                  transaction: t.id,
                                  final_payment: !!f.finalMatch,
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
                {f.id &&
                  line("Сверить остатки", "", () =>
                    open("Сверка счетов", {
                      date: today,
                      reserve: amount(b.reserve),
                    }),
                  )}
                {field("name", "Название", "text", true)}
                {select("kind", "Тип", {
                  card: "Карта",
                  saving: "Накопительный",
                  cash: "Наличные",
                })}
                <div className="fields">
                  {field("date", "Начало", "date", true)}
                  {field(
                    "opening",
                    f.current_balance && f.date === today
                      ? "Полный остаток сегодня ₽"
                      : "Начальный остаток ₽",
                  )}
                </div>
                {line(
                  "Разница последней сверки",
                  cash(d.balances.find((a) => a.id === f.id)?.difference),
                )}
                {submit("Сохранить")}
              </>
            )}
            {modal === "Цель" && (
              <>
                {field("name", "Название", "text", true)}
                <div className="fields">
                  {field(
                    "amount",
                    f.name?.trim().toLowerCase() === "на кредит"
                      ? "Сумма досрочного взноса ₽"
                      : "Стоимость ₽",
                    "text",
                    true,
                  )}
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
                  {(f.payments ?? []).map((p, k: number) => (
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
                            (f.payments ?? []).filter(
                              (_, j: number) => k !== j,
                            ),
                          )
                        }
                      >
                        <X size={18} />
                      </button>
                    </div>
                  ))}
                  {line("Добавить взнос", "+", () =>
                    put("payments", [
                      ...(f.payments ?? []),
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
                  {d.timeline.map((r, i: number) => (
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
                <p>
                  Укажите ожидаемые выплаты по отдельности. Поля с нулевой
                  суммой можно пропустить. Эти изменения касаются выбранного
                  месяца.
                </p>
                {planFields(plan)}
                {preview && resultLines(preview)}
                {field("save_date", "Дата пополнения", "date")}
                {submit(preview ? "Сохранить" : "Проверить расчёт")}
              </>
            )}
            {modal === "Шаблон месяца" && (
              <>
                <p>
                  Применяется к новым месяцам. Для дат повторяется день месяца.
                </p>
                <details>
                  <summary>Настроить повторения</summary>
                  {b.schedules.items.map((i) =>
                    line(i.name, i.amount, () =>
                      open("Повторение", {
                        ...i,
                        amount: amount(i.amount),
                        funded: amount(i.funded),
                        cover: amount(i.cover),
                        list: i.dates?.join(", "),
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
            {modal === "Сверка счетов" && (
              <>
                {field("date", "Дата сверки", "date", true)}
                <p>
                  Перепишите полные остатки из банка, включая отложенные деньги.
                  Пустые поля оставят счета без изменений.
                </p>
                {accounts.map((a) => field("sum." + a.id, a.name + " ₽"))}
                {field("reserve", "Оставить в резерве ₽")}
                <small>
                  Это часть уже указанных денег. Не вычитайте резерв из остатка
                  счёта вручную.
                </small>
                {line("Распределено по целям", d.allocated)}
                {preview && (
                  <>
                    {preview.reviews?.map((r) => (
                      <React.Fragment key={r.id}>
                        <h3>{acc(r.id)}</h3>
                        {!!r.rows.length && (
                          <p>Отметьте операции, уже вошедшие в сумму.</p>
                        )}
                        {r.rows.map((t) => (
                          <label key={t.id} className="check">
                            <input
                              type="checkbox"
                              checked={t.included}
                              disabled={busy}
                              onChange={(e) => {
                                const included = {
                                  ...f.included,
                                  [r.id]: {
                                    ...f.included?.[r.id],
                                    [t.id]: e.target.checked,
                                  },
                                };
                                put("included", included);
                                action(() =>
                                  previewData(
                                    "reconcile/preview",
                                    reconcileData(included),
                                  ),
                                );
                              }}
                            />
                            {t.name} · {cash(t.amount)}
                          </label>
                        ))}
                        {line(
                          "По записям на момент сверки",
                          cash(r.calculated),
                        )}
                        {line("Разница с банком", cash(r.difference))}
                      </React.Fragment>
                    ))}
                    <h3>После сверки</h3>
                    {preview.balances?.map((a) =>
                      line(acc(a.id), cash(a.balance)),
                    )}
                    {resultLines(preview)}
                  </>
                )}
                {submit(preview ? "Подтвердить сверку" : "Проверить расчёт")}
              </>
            )}
            {modal === "Счета" && (
              <>
                {line("Сверить счета и резерв", d.reserve, () =>
                  open("Сверка счетов", {
                    date: today,
                    reserve: amount(b.reserve),
                  }),
                )}
                {accounts.map((a) =>
                  row(
                    a.id,
                    Wallet,
                    a.name,
                    a.checked
                      ? "Сверка · " + fmt(a.checked)
                      : "Уточнить остаток",
                    controls.balance(a.id),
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
                <PaymentAlerts
                  due={due}
                  controls={controls}
                  visit={visit}
                  enabled={reminderMode === "on"}
                  toggle={toggleReminders}
                />
                {d.alerts.length ? (
                  <ul className="alert-list">
                    {d.alerts.map((v: string, i: number) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                ) : null}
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
                      {label} ·{" "}
                      {
                        (k === "warn" ? (f.warn ?? []) : (f.archived ?? []))
                          .length
                      }
                    </summary>
                    {d.category_names.map((n: string) => (
                      <label className="toggle" key={n}>
                        <input
                          type="checkbox"
                          checked={(k === "warn"
                            ? (f.warn ?? [])
                            : (f.archived ?? [])
                          ).includes(n)}
                          onChange={(e) =>
                            put(
                              k,
                              e.target.checked
                                ? [
                                    ...(k === "warn"
                                      ? (f.warn ?? [])
                                      : (f.archived ?? [])),
                                    n,
                                  ]
                                : (k === "warn"
                                    ? (f.warn ?? [])
                                    : (f.archived ?? [])
                                  ).filter((x: string) => x !== n),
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
            {modal === undoTitle &&
              (d.undo && f.undoVersion === d.version ? (
                <>
                  <UndoDetails info={d.undo} controls={controls} />
                  {submit("Подтвердить отмену")}
                </>
              ) : (
                <p role="alert">Бюджет изменился. Откройте отмену заново.</p>
              ))}
            {modal === historyTitle && (
              <BalanceHistory version={d.version} cash={cash} />
            )}
            {modal === "Журнал изменений" && (
              <>
                {journal.isLoading
                  ? "Загрузка…"
                  : journal.isError
                    ? "Не удалось получить журнал"
                    : journal.data?.length
                      ? journal.data.map((r, i: number) => {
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
                                    } as Record<string, string>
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
                    line("Новее", "", () =>
                      put("offset", (f.offset ?? 0) - 100),
                    )}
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
                  {(f.lines ?? []).map((l, i: number) => (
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
                            value={l[k as keyof typeof l]}
                            required
                            onChange={(e) => {
                              show(undefined);
                              put(
                                "lines",
                                (f.lines ?? []).map((r, j: number) =>
                                  j === i ? { ...r, [k]: e.target.value } : r,
                                ),
                              );
                            }}
                          />
                        </label>
                      ))}
                      {(f.lines ?? []).length > 1 &&
                        line("Убрать этап", "", () => {
                          show(undefined);
                          put(
                            "lines",
                            (f.lines ?? []).filter((_, j: number) => i !== j),
                          );
                        })}
                    </div>
                  ))}
                </div>
                {line("Добавить этап", "+", () => {
                  show(undefined);
                  put("lines", [...(f.lines ?? []), routeLine()]);
                })}
                {preview?.months?.map((x) =>
                  line(
                    monthName(x.month),
                    cash(x.before) + " → " + cash(x.after),
                  ),
                )}
                {submit(preview ? "Сохранить маршрут" : "Рассчитать остаток")}
              </>
            )}
            {modal === "Правила" && (
              <>
                {b.rules.map((r) =>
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
                      {preview.changes
                        .filter((r) => "category" in r)
                        .map((r) =>
                          line(
                            r.name + " · " + fmt(r.date),
                            r.before + " → " + r.category,
                          ),
                        )}
                      {primary("Применить изменения", () =>
                        action(() =>
                          write("rules/apply", {
                            ids: preview.changes
                              ?.filter((r) => "category" in r)
                              .map((r) => r.id),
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

            {modal === "Выписка" && (
              <ImportForm
                {...{
                  batch,
                  b,
                  accounts,
                  pdfImport,
                  busy,
                  show,
                  preview,
                  fields,
                  controls,
                }}
              />
            )}
            {modal === "История импорта" && (
              <>
                {!d.imports.length && <p>Пока нет загруженных выписок</p>}
                {toggle(
                  "keep_edited",
                  "При отмене сохранить изменённые вручную операции",
                )}
                {d.imports.map((r) => (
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
                  Сначала платежи и дневной лимит, затем поступления. После
                  границы периода показан только план. Резерв уже вычтен. Лимиты
                  категорий в этот прогноз не входят.
                </p>
                {dayRows.map((r) => (
                  <details key={r.date}>
                    <summary>
                      {fmt(r.date)} · {cash(r.projected_balance ?? r.balance)}
                    </summary>
                    {line("Списания", r.out)}
                    {line("Приход", r.income)}
                    {r.spending != null && line("На каждый день", r.spending)}
                    {line("Минимум", cash(r.projected_low ?? r.low))}
                    {r.warnings.map((w) =>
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
                {line("Осталось оплатить", d.pending)}
                {line("До конца месяца", d.forecast)}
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
                {d.balances.map((a) =>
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
              <Analytics
                key={m}
                d={d}
                previous={shift(m, -1)}
                controls={controls}
                selectCategory={(k) => {
                  close();
                  listing(k);
                }}
                edit={tx}
              />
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
                      <img
                        alt=""
                        src={src(i, Number(f.season), Number(f.time))}
                      />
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
