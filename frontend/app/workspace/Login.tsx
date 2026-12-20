import { api, ApiError, InvalidResponseError } from "../api";
import type { ScreenState } from "./controls";
import { Logo } from "./labels";

export function Login({ model }: { model: ScreenState }) {
  const { f, dash, form, action, field, primary, artwork, fail } = model;
  return (
    <main className="welcome">
      <div className="login">
        <div className="cover">
          <Logo />
          {artwork(0)}
        </div>
        {dash.isLoading ? (
          "Загрузка…"
        ) : dash.error instanceof ApiError && dash.error.status === 401 ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              action(async () => {
                await api("auth/login", { password: f.password });
                form({});
                await dash.refetch();
              });
            }}
          >
            <h1>Вход в Catyq</h1>
            {field("password", "Пароль владельца", "password", true)}
            {fail}
            {primary("Войти")}
          </form>
        ) : (
          <div className="connection-error">
            {fail || (
              <p role="alert">
                {dash.error instanceof InvalidResponseError ||
                dash.error instanceof SyntaxError
                  ? "Не удалось прочитать данные бюджета. Проверьте, что сервер и веб-приложение обновлены вместе."
                  : dash.error instanceof ApiError
                    ? dash.error.message
                    : "Нет подключения к серверу"}
              </p>
            )}
            {primary("Повторить", () => dash.refetch())}
          </div>
        )}
      </div>
    </main>
  );
}
