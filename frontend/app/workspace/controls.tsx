import {
  Building2,
  Car,
  ChevronRight,
  CircleParking,
  Fuel,
  House,
  ShoppingBasket,
  Wallet,
  Wifi,
} from "lucide-react";
import React, { useRef } from "react";
import type { Draft } from "../models";
import { rub } from "../money";
import type { Editor } from "./useEditor";
import type { Workspace } from "./useWorkspace";

export function useControls(state: Workspace & Editor) {
  const {
    style,
    theme,
    motion,
    manga,
    hidden,
    modal,
    f,
    error,
    busy,
    dash,
    refreshFailed,
    data,
    today,
    accounts,
    manualCategory,
    put,
    close,
  } = state;

  const cash = (v: number | null | undefined) => {
    if (hidden) return "••••";
    return v == null ? "Неизвестно" : rub(v);
  };

  const amount = (n: number | null | undefined) =>
    n == null ? "" : String(n / 100).replace(".", ",");

  const acc = (id?: string) =>
    accounts.find((a) => a.id === id)?.name || "Без счёта";

  const input = (form: Draft, key: string) =>
    form[key] == null ? undefined : String(form[key]);

  const field = (
    k: string,
    label: string,
    type = "text",
    required = false,
    placeholder = "",
  ) => (
    <label key={k}>
      {label}
      <input
        type={type}
        autoFocus={
          (k === "amount" && modal === "Операция") ||
          type === "password" ||
          (k === "category" && manualCategory)
        }
        list={k === "category" ? "categories" : undefined}
        placeholder={placeholder}
        required={required}
        value={
          input(f, k) ??
          (data?.setup && k === "start"
            ? today
            : data?.setup && k.startsWith("date")
              ? data.plan.items.find((i) => "date" + i.id === k)?.date || ""
              : "")
        }
        inputMode={
          type === "text" && /₽|км|литр|л\/100/.test(label)
            ? "decimal"
            : undefined
        }
        onChange={(e) => put(k, e.target.value)}
      />
    </label>
  );

  const select = (
    k: string,
    label: string,
    options: Record<string, string> | string[],
  ) => (
    <label>
      {label}
      <select
        value={input(f, k) ?? ""}
        onChange={(e) => put(k, e.target.value)}
      >
        {Object.entries(options).map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );

  const toggle = (k: string, label: string) => (
    <label className="toggle">
      <input
        type="checkbox"
        checked={!!f[k]}
        onChange={(e) => put(k, e.target.checked)}
      />
      {label}
    </label>
  );

  const buttons = (
    o: Record<string, string>,
    v: string | undefined,
    fn: (x: string) => void,
  ) => (
    <div className="switch">
      {Object.entries(o).map(([k, t]) => (
        <button
          type="button"
          aria-pressed={v === k}
          key={k}
          onClick={() => fn(k)}
        >
          {t}
        </button>
      ))}
    </div>
  );

  const primary = (s: string, fn?: () => void) => (
    <button
      className="primary"
      type={fn ? "button" : "submit"}
      disabled={busy}
      onClick={fn}
    >
      {s}
    </button>
  );

  const submit = (label: string) => <footer>{primary(label)}</footer>;

  const line = (
    s: string,
    n: number | string | null | undefined,
    fn?: () => void,
  ) => (
    <button type="button" key={s} className="line" disabled={!fn} onClick={fn}>
      <span>{s}</span>
      <b>{typeof n === "number" || n == null ? cash(n) : n}</b>
      {fn && <ChevronRight size={16} />}
    </button>
  );

  const artwork = (index: number) =>
    motion !== "hide" &&
    manga && (
      <img
        className="panel"
        data-scene={index}
        alt=""
        src={"/m" + index + ".webp"}
      />
    );

  const icon = (name: string) =>
    name === "Продукты"
      ? ShoppingBasket
      : name === "Топливо"
        ? Fuel
        : name === "Парковки"
          ? CircleParking
          : name === "net" || /интернет|связь/i.test(name)
            ? Wifi
            : name === "home"
              ? Building2
              : /кредит|loan|поезд|авто/i.test(name)
                ? Car
                : /коммун|дом/i.test(name)
                  ? Building2
                  : Wallet;

  const row = (
    id: string,
    Icon: typeof House,
    name: string,
    sub: string,
    n: number | string | null | undefined,
    fn: () => void,
    bar?: number,
    warn = false,
  ) => (
    <button
      type="button"
      className={"row " + (warn ? "warning" : "")}
      key={id}
      onClick={fn}
    >
      <i>
        <Icon size={20} />
      </i>
      <div>
        <strong>{name}</strong>
        {sub && <small>{sub}</small>}
      </div>
      {bar != null && (
        <div className="bar">
          <span style={{ width: Math.min(100, bar * 100) + "%" }} />
        </div>
      )}
      <b>{typeof n === "number" || n == null ? cash(n) : n}</b>
      <ChevronRight size={16} />
    </button>
  );

  // Touch browsers can defer :active until the finger has already lifted.
  const touching = useRef<Element | null>(null);

  const release = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.pointerType !== "touch") return;
    touching.current?.removeAttribute("data-touching");
    touching.current = null;
  };

  const shell = (children: React.ReactNode) => (
    <div
      className={[style, theme, motion, hidden ? "private" : ""].join(" ")}
      onPointerDownCapture={(e) => {
        if (!e.isPrimary || e.pointerType !== "touch") return;
        release(e);
        touching.current = (e.target as Element).closest(
          "button:enabled, a[href], summary, .file-picker, .toggle, select:enabled, input:enabled:not([type=file])",
        );
        touching.current?.setAttribute("data-touching", "");
      }}
      onPointerUpCapture={release}
      onPointerCancelCapture={release}
      onLostPointerCapture={release}
    >
      {children}
    </div>
  );

  const fail = error && (
    <p role="alert">
      {error}
      {error.includes("изменились") && (
        <button
          type="button"
          onClick={() => {
            close();
            dash.refetch();
          }}
        >
          Обновить
        </button>
      )}
    </p>
  );
  const refreshNotice = refreshFailed && (
    <p role="alert">
      Не удалось обновить бюджет. Показаны последние загруженные данные.{" "}
      <button
        type="button"
        className="outline"
        disabled={dash.isFetching}
        onClick={() => dash.refetch()}
      >
        Повторить
      </button>
    </p>
  );
  return {
    cash,
    amount,
    acc,
    input,
    field,
    select,
    toggle,
    buttons,
    primary,
    submit,
    line,
    artwork,
    icon,
    row,
    shell,
    fail,
    refreshNotice,
  };
}

export type ScreenState = Workspace & Editor & ReturnType<typeof useControls>;
