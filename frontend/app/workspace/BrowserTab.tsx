import { ApiError } from "../api";
import { titles } from "./labels";
import type { Workspace } from "./useWorkspace";

// Tab titles are also recorded in browser history. Only use fixed labels here.
const screens = [
  "Отчёты",
  "Операция",
  "Выписка",
  "Счета",
  "Уведомления",
  "Прогноз по дням",
  "Прогноз капитала",
];

function section({ canDisplay, data, dash, tab, modal }: Workspace) {
  if (!data || !canDisplay) {
    return dash.error instanceof ApiError && dash.error.status === 401
      ? "Вход"
      : "";
  }
  if (data.setup) return "Настройка";
  return screens.includes(modal) ? modal : titles[tab];
}

export function BrowserTab({ workspace }: { workspace: Workspace }) {
  const { manga, dark, mark } = workspace;
  const name = section(workspace);
  const canvas = manga
    ? dark
      ? "#181817"
      : "#faf9f5"
    : dark
      ? "#0e1929"
      : "#fcfdff";

  return (
    <>
      <title>{name ? name + " · Catyq" : "Catyq"}</title>
      <link rel="icon" type="image/svg+xml" sizes="any" href={mark + ".svg"} />
      <link rel="apple-touch-icon" sizes="180x180" href={mark + ".png"} />
      <meta name="theme-color" content={canvas} />
    </>
  );
}
