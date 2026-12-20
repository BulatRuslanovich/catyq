import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Moon,
  Plus,
  Sun,
  Upload,
} from "lucide-react";
import type { DashboardModel } from "./dashboard";
import { TabMark, Logo, titles } from "./labels";
import { fmt, monthName, shift } from "../dates";

export function Navigation({ model }: { model: DashboardModel }) {
  const {
    paint,
    hide,
    dark,
    hidden,
    tab,
    m,
    alertCount,
    open,
    tx,
    nav,
    openImport,
    currentMonth,
  } = model;
  const { plan } = model;
  return (
    <aside>
      <div className="topbar">
        <Logo />
        <button
          className="month-toggle mobile"
          popoverTarget="pick-month"
          aria-label={"Выбрать месяц · " + monthName(m)}
        >
          {currentMonth ? (
            fmt(m + "-01", { month: "long" })
          ) : (
            <>
              <span className="month-long">{monthName(m)}</span>
              <span className="month-compact">
                {m.slice(5) + "." + m.slice(0, 4)}
              </span>
            </>
          )}
          <ChevronDown size={15} />
        </button>
        <div popover="auto" id="pick-month">
          <MonthPicker model={model} />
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
            return (
              <button
                key={i}
                aria-current={tab === i ? "page" : undefined}
                onClick={() => nav(i)}
              >
                <TabMark tab={i} />
                {s}
              </button>
            );
          })}
        </nav>
        <div className="quick-actions">
          <button
            className="square desktop"
            title="Тема"
            aria-label={dark ? "Включить светлую тему" : "Включить тёмную тему"}
            onClick={() => paint(dark ? "light" : "dark")}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            className="square"
            title="Приватность"
            aria-label={hidden ? "Показать суммы" : "Скрыть суммы"}
            onClick={() => hide(hidden ? "off" : "on")}
          >
            {hidden ? <EyeOff /> : <Eye />}
          </button>
          {tab === 0 && (
            <div className="bankstrip">
              <button
                className="square bell"
                title="Уведомления"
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
            aria-label={plan.closed ? "Месяц закрыт" : "Добавить операцию"}
            title={
              plan.closed
                ? "Сначала откройте месяц для пересмотра"
                : "Новая операция"
            }
            onClick={() => tx()}
          >
            <Plus />
            <span className="desktop">Добавить операцию</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

export function MonthPicker({ model }: { model: DashboardModel }) {
  const { m, plan, setMonth, selectDay, pick } = model;

  function choose(month: string) {
    setMonth(month);
    selectDay("");
    pick([]);
  }

  return (
    <div className="month">
      {" "}
      <button title="Предыдущий месяц" onClick={() => choose(shift(m, -1))}>
        <ChevronLeft />
      </button>
      <button title="Вернуться к текущему месяцу" onClick={() => choose("")}>
        {monthName(m)}
        {plan.closed ? " · закрыт" : ""}
      </button>
      <button title="Следующий месяц" onClick={() => choose(shift(m, 1))}>
        <ChevronRight />
      </button>
    </div>
  );
}
