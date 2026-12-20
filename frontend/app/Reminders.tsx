import { useEffect, useState } from "react";
import type { Report } from "./schema";
import type { Controls } from "./controls";

export function usePayments(
  report: Report | undefined,
  enabled: boolean,
  icon: string,
) {
  const due = (report?.upcoming ?? []).filter((v) => v.days <= 3);
  const today = report?.server_date;
  const count = due.filter((v) => v.days <= 1).length;

  useEffect(() => {
    if (
      !today ||
      !enabled ||
      !count ||
      !("Notification" in window) ||
      Notification.permission !== "granted"
    )
      return;
    const key = "catyq-payment-day";
    if (localStorage.getItem(key) === today) return;
    try {
      const alert = new Notification("Catyq", {
        body: "Проверьте платежи на сегодня и завтра",
        icon,
        tag: "catyq-payments",
      });
      alert.onclick = () => {
        window.focus();
        alert.close();
      };
      localStorage.setItem(key, today);
    } catch {
      /* Some mobile browsers only support notifications from service workers. */
    }
  }, [count, today, enabled, icon]);

  return due;
}

export function PaymentAlerts({
  due,
  icon,
  controls,
  visit,
  enabled,
  toggle,
}: {
  due: NonNullable<Report["upcoming"]>;
  icon: string;
  controls: Controls;
  visit: (id: string, date: string) => void;
  enabled: boolean;
  toggle: (v: string) => void;
}) {
  const [message, setMessage] = useState("");
  const supported =
    typeof window !== "undefined" &&
    "Notification" in window &&
    window.isSecureContext;

  async function change() {
    setMessage("");
    if (enabled && Notification.permission === "granted") {
      toggle("off");
      return;
    }
    try {
      if ((await Notification.requestPermission()) === "granted") {
        if (!due.some((v) => v.days <= 1)) {
          const test = new Notification("Catyq", {
            body: "Напоминания о платежах включены",
            icon,
            tag: "catyq-start",
          });
          setTimeout(() => test.close(), 3000);
        }
        toggle("on");
      } else setMessage("Разрешите уведомления в настройках сайта.");
    } catch {
      setMessage(
        "Браузер не поддерживает такие уведомления. Платежи останутся здесь.",
      );
    }
  }

  return (
    <>
      <h3>Ближайшие платежи</h3>
      {due.length ? (
        due.map((v) => (
          <div key={v.date + v.id}>
            {controls.line(
              (v.days === 0
                ? "Сегодня"
                : v.days === 1
                  ? "Завтра"
                  : controls.fmt(v.date)) +
                " · " +
                v.name,
              v.left,
              () => visit(v.id, v.date),
            )}
          </div>
        ))
      ) : (
        <p>На сегодня и ближайшие три дня платежей нет.</p>
      )}
      {supported && (
        <>
          {controls.line(
            "Напоминания в браузере",
            enabled && Notification.permission === "granted" ? "Вкл" : "Выкл",
            change,
          )}
          <small>
            Пока Catyq открыт, напомним о платежах на сегодня и завтра. Без сумм
            и названий.
          </small>
          {message && <p role="status">{message}</p>}
        </>
      )}
    </>
  );
}
