import "@fontsource-variable/onest";
import "./style.css";
import "./desktop.css";
import "./dashboard.css";
import "./interaction.css";
import "./analytics.css";
export const viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};
export const metadata = { title: "Catyq · Личные финансы" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
