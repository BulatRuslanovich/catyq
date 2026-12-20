import { ChevronLeft, ChevronRight } from "lucide-react";
import { cents } from "../money";
import { Logo } from "./labels";
import { fmt } from "../dates";
import type { BudgetState } from "./planEditor";

export function Setup({ model }: { model: BudgetState }) {
  const d = model.data;
  if (!d?.setup) return null;
  const plan = d.plan;
  const {
    phase,
    setPhase,
    f,
    err,
    preview,
    show,
    today,
    draftVersion,
    previewData,
    action,
    write,
    cash,
    input,
    field,
    toggle,
    primary,
    line,
    artwork,
    fail,
    refreshNotice,
    planFields,
    makePlan,
    resultLines,
  } = model;
  const quick = phase === -1;

  const changePhase = (next: number) => {
    draftVersion.current++;
    show(undefined);
    err("");
    setPhase(next);
    window.scrollTo(0, 0);
  };

  return (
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
                  Введите суммы из банка. Ноль означает пустой счёт. Неизвестный
                  остаток оставьте пустым.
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
    </main>
  );
}
