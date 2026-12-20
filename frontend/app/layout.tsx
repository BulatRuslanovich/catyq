import "@fontsource/onest/400.css";
import "@fontsource/onest/500.css";
import "@fontsource/onest/600.css";
import "@fontsource/onest/700.css";
import "@fontsource/onest/800.css";
import "@fontsource/onest/900.css";
import "@fontsource/oswald/700.css";
import "@fontsource/nunito/900.css";
import "./styles/base.css";
import "./styles/elements.css";
import "./styles/layout.css";
import "./styles/operations.css";
import "./styles/responsive.css";
import "./styles/forms.css";
import "./styles/navigation.css";
import "./styles/today.css";
import "./styles/balances.css";
import "./styles/sections.css";
import "./styles/interaction.css";
import "./styles/analytics.css";

export const viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};
export const metadata = {
  applicationName: "Catyq",
  appleWebApp: { title: "Catyq", capable: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
