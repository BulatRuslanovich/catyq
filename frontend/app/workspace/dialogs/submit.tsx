import { guidedData, shortcuts } from "../../budgetRequests";
import { undoTitle } from "../../More";
import { expenseData } from "../../expense";
import { upload } from "../../imports";
import { cents } from "../../money";
import type { DashboardModel } from "../dashboard";
import { uid } from "../labels";

export async function submitDialog(model: DashboardModel) {
  const {
    modal,
    f,
    preview,
    picked,
    m,
    rows,
    previewData,
    write,
    eventData,
    makePlan,
    reconcileData,
    routeData,
  } = model;
  const { d, b, plan } = model;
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

  const saveRecord = (path: string, payload: unknown) =>
    write(f.id ? path + "/" + f.id : path, payload, f.id ? "PATCH" : "POST");

  switch (modal) {
    case undoTitle:
      if (!d.undo || f.undoVersion !== d.version)
        throw Error("Бюджет изменился. Откройте отмену заново.");
      return write("undo");
    case "Операция": {
      const data = expenseData(f, rows);
      return saveRecord("transactions", data);
    }
    case "Планирование":
      return saveRecord("events", { ...eventData(), id: f.id || undefined });
    case "Сверка счетов":
      if (!preview) return previewData("reconcile/preview", reconcileData());
      return write("reconcile", reconcileData());
    case "Счёт":
      return saveRecord("accounts", {
        ...f,
        opening: f.opening ? cents(f.opening) : null,
        bank_balance: f.bank_balance ? cents(f.bank_balance) : null,
        checked: f.checked || null,
      });
    case "Цель":
      return saveRecord("goals", {
        ...f,
        priority: Number(f.priority) || 0,
        amount: cents(f.amount),
        allocated: cents(f.allocated),
        deadline: f.deadline || null,
      });
    case "Автокредит":
      return write("loans", {
        loan_end: f.loan_end,
        debt: f.debt ? cents(f.debt) : null,
        last_payment: f.last_payment ? cents(f.last_payment) : null,
        raised: f.raised,
        payments: (f.payments ?? []).map((p) => ({
          ...p,
          amount: cents(p.amount),
        })),
      });
    case "Правила":
      return saveRecord("rules", { ...f, priority: Number(f.priority || 0) });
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
      if (!preview) return previewData("routes/preview", routeData());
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
    case "Бюджет": {
      const payload = { ...makePlan(plan), save_date: f.save_date || null };
      if (!preview) return previewData("budget/preview", payload);
      return write("plans/" + m, payload, "PUT");
    }
    case "Шаблон месяца":
      return write("schedules", makePlan(b.schedules));
    case "Категоризация":
      return write("categories", {
        ids: picked,
        category: f.category,
      });
    case "Выписка":
      return submitImport(model);
  }
}

async function submitImport(model: DashboardModel) {
  const {
    batch,
    setBatch,
    pdfImport,
    draftVersion,
    f,
    preview,
    previewData,
    write,
    nav,
  } = model;
  if (batch) {
    const options = {
      decisions: f.decisions || {},
      links: f.links || {},
      after_check: f.after || {},
      profile_name: pdfImport ? "" : f.profile_name || "",
      reopen: !!f.reopen,
    };
    if (batch.closed?.length && !preview)
      return previewData("imports/" + batch.id + "/preview", options);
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
