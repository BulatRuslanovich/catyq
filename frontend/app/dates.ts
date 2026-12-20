export const fmt = (
  s: string | null | undefined,
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" },
) => (s ? new Date(s + "T12:00").toLocaleDateString("ru", opts) : "Без даты");

export const monthName = (s: string) =>
  fmt(s + "-01", { month: "long", year: "numeric" }).replace(" г.", "");

export const shift = (m: string, k: number) =>
  new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + k, 1))
    .toISOString()
    .slice(0, 7);
