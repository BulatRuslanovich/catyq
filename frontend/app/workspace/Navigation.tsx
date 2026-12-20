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
import { icons, Logo, titles } from "./labels";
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
    styleSwitch,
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
          {currentMonth ? fmt(m + "-01", { month: "long" }) : monthName(m)}{" "}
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
      <button onClick={() => choose("")}>
        {monthName(m)}
        {plan.closed ? " · закрыт" : ""}
      </button>
      <button title="Следующий месяц" onClick={() => choose(shift(m, 1))}>
        <ChevronRight />
      </button>
    </div>
  );
}
