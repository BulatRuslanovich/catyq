import "@fontsource-variable/onest";
import "./styles/base.css";
import "./styles/elements.css";
import "./styles/layout.css";
import "./styles/operations.css";
import "./styles/responsive.css";
import "./styles/forms.css";
import "./styles/navigation.css";
import "./styles/today.css";
import "./styles/balances.css";
import "./styles/interaction.css";
import "./styles/analytics.css";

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
