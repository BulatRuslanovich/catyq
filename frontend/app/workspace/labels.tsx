import {
  ArrowRightLeft,
  CalendarDays,
  Ellipsis,
  House,
  Target,
} from "lucide-react";

export const titles = ["Сегодня", "Операции", "План", "Цели", "Ещё"];
export const icons = [House, ArrowRightLeft, CalendarDays, Target, Ellipsis];
export const moods = [
  "Всё по плану",
  "Экономия за неделю",
  "Доход поступил",
  "Близко к лимиту",
  "Перерасход",
  "Цель достигнута",
  "Сладких снов",
];
export const types: Record<string, string> = {
  expense: "Расход",
  income: "Доход",
  transfer: "Перевод",
  refund: "Возврат",
  unknown: "На проверке",
};

export function Logo() {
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

export const uid = () => crypto.randomUUID();
