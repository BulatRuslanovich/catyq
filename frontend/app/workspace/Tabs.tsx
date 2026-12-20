import { ChevronRight, Upload } from "lucide-react";
import { Goals } from "../Goals";
import { More } from "../More";
import { Operations } from "../Operations";
import { Planning } from "../Planning";
import { Today } from "../Today";
import type { DashboardModel } from "./dashboard";
import { moods, titles, types } from "./labels";
import { fmt } from "../dates";
import { MonthPicker } from "./Navigation";

export function Tabs({ model }: { model: DashboardModel }) {
  const {
    theme,
    paint,
    motion,
    move,
    hidden,
    art,
    bank,
    setBank,
    range,
    setRange,
    tab,
    modal,
    search,
    filter,
    picked,
    pick,
    day,
    setDay,
    selectDay,
    today,
    rows,
    accounts,
    items,
    cats,
    scope,
    setScope,
    selecting,
    setSelecting,
    showFilters,
    setShowFilters,
    togglePick,
    limit,
    setLimit,
    prefs,
    reaction,
    open,
    refreshNotice,
    defaultDate,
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
    routeLine,
    item,
    pending,
    savings,
    styleSwitch,
    calendar,
    offset,
    fieldCalendar,
    currentMonth,
    pastMonth,
    headline,
    partialNotice,
    filtered,
    timeline,
    points,
    controls,
  } = model;
  const { d, b, plan } = model;
  return (
    <main>
      <header className={tab === 0 ? "desktop" : ""}>
        <h1>{titles[tab]}</h1>
        <div className="desktop">
          <MonthPicker model={model} />
        </div>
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
  );
}
