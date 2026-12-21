export const titles = ["Сегодня", "Операции", "План", "Цели", "Ещё"];
// A sunrise, receipt, desk calendar, summit flag and grid. The second
// path fills in when the corresponding section is open.
const marks = [
  [
    "M2 16h20M6 16a6 6 0 0 1 12 0M12 3v3M4 6l2 2m14-2-2 2M2 11l1.5.5M22 11l-1.5.5M6 20h12",
    "M6 16a6 6 0 0 1 12 0z",
  ],
  ["M5 2h14v20l-3-2-4 2-4-2-3 2z M8 8h8m-8 4h4m-4 4h8", "M5 2h14v3H5z"],
  ["M3 5h18v16H3z M3 9h18M8 3v4m8-4v4M8 14l3 3 5-5", "M3 5h18v4H3z"],
  [
    "M2 21l8-10 4 5 3-3 5 8zM10 11V2l10 3-10 3",
    "M10 2l10 3-10 3z M3 21l7-9-3 9z",
  ],
  [
    "M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z",
    "M14 4h7v7h-7z M3 15h7v6H3z",
  ],
];
export function TabMark({ tab }: { tab: number }) {
  const [outline, detail] = marks[tab];
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={detail} stroke="none" fill="currentColor" />
      <path d={outline} />
    </svg>
  );
}
export const moods = [
  "Всё по плану",
  "Экономия за неделю",
  "Доход поступил",
  "Близко к лимиту",
  "Риск нехватки денег",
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
  return <div className="logo">Catyq</div>;
}

export function uid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Browsers expose getRandomValues, but not randomUUID, on a LAN HTTP origin.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
