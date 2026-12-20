import type { Report } from "../schema";
import React, { useEffect, useRef, useState } from "react";
import { usePayments } from "../Reminders";
import { api } from "../api";
import type { Batch, Draft, Preview } from "../models";
import { temporaryFailure, useDashboard, useHistory } from "../queries";

function useSetting(name: string, initial: string) {
  const [s, set] = useState(initial);

  useEffect(
    () => set(localStorage.getItem("catyq-" + name) || initial),
    [name, initial],
  );

  return [
    s,
    (v: string) => {
      set(v);
      localStorage.setItem("catyq-" + name, v);
    },
  ] as const;
}

function useAppearance() {
  const [style, change] = useSetting("style", "manga"),
    [theme, paint] = useSetting("theme", "light"),
    [reminderMode, toggleReminders] = useSetting("payments", "off"),
    [privacy, hide] = useSetting("private", "off"),
    [motion, move] = useSetting("motion", "animate"),
    [drawing, draw] = useSetting("drawing", "auto");
  const dark = theme === "dark",
    manga = style === "manga",
    hidden = privacy === "on",
    art = drawing === "auto" ? manga : drawing === "manga";

  const setStyle = (s: string) => {
    change(s);
    draw("auto");
  };

  return {
    style,
    theme,
    paint,
    reminderMode,
    toggleReminders,
    hide,
    motion,
    move,
    draw,
    dark,
    manga,
    mark: manga ? "/catyq-manga" : "/catyq-classic",
    hidden,
    art,
    setStyle,
  };
}

export function useWorkspace() {
  const appearance = useAppearance();
  const { reminderMode, motion, hidden } = appearance;
  const [bank, setBank] = useState(""),
    [range, setRange] = useState("6"),
    [phase, setPhase] = useState(-1);
  const [tab, go] = useState(0),
    [month, setMonth] = useState(""),
    [modal, set] = useState(""),
    [f, setDraft] = useState<Draft>({}),
    [error, err] = useState(""),
    [busy, wait] = useState(false),
    [search, filter] = useState(""),
    [preview, show] = useState<Preview>(),
    [picked, pick] = useState<string[]>([]),
    [day, setDay] = useState(""),
    [weekAnchor, setWeekAnchor] = useState(""),
    [batch, setBatch] = useState<Batch>();

  const selectDay = (date: string) => {
    setDay(date);
    setWeekAnchor(date);
  };

  const dialog = useRef<HTMLDialogElement>(null),
    pendingWrite = useRef<{ fingerprint: string; key: string } | null>(null),
    revision = useRef(0);
  const dash = useDashboard(month);
  const refreshFailed = temporaryFailure(dash.error);
  const canDisplay = !dash.error || refreshFailed;
  const data = dash.data,
    report = data?.setup ? undefined : data,
    m = data?.month ?? "",
    today = report?.server_date || data?.today || "",
    rows = report?.rows ?? [],
    accounts = data?.book.accounts ?? [],
    items = report?.items ?? [],
    cats = report?.categories ?? [];
  const due = usePayments(
    dash.error ? undefined : report,
    reminderMode === "on",
    appearance.mark + ".png",
  );
  const alertCount = due.length + (report?.alerts.length ?? 0);
  const [scope, setScope] = useState("all");
  const [selecting, setSelecting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const togglePick = (id: string) =>
    pick((old) =>
      old.includes(id) ? old.filter((x) => x !== id) : [...old, id],
    );

  const [limit, setLimit] = useState(100);
  const [manualCategory, setManualCategory] = useState(false);
  const pdfImport = modal === "Выписка" && /\.pdf$/i.test(f.file?.name || "");
  const recent = React.useMemo(
    () =>
      rows
        .filter((t) => t.kind === "expense")
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((t) => t.category),
    [rows],
  );
  const prefs = data?.book.preferences,
    names: string[] = (report?.category_names || []).filter(
      (k: string) => !prefs?.archived?.includes(k),
    );
  const journal = useHistory(data?.version, f.offset, modal, hidden);

  useEffect(() => {
    const refresh = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };

    window.addEventListener("pageshow", refresh);
    return () => window.removeEventListener("pageshow", refresh);
  }, []);

  const reaction = useReaction(
    tab,
    hidden,
    motion,
    !!report?.plan && today.startsWith(m),
    data?.version ?? 0,
    report,
  );
  return {
    ...appearance,
    bank,
    setBank,
    range,
    setRange,
    phase,
    setPhase,
    tab,
    go,
    month,
    setMonth,
    modal,
    set,
    f,
    setDraft,
    error,
    err,
    busy,
    wait,
    search,
    filter,
    preview,
    show,
    picked,
    pick,
    day,
    setDay,
    weekAnchor,
    batch,
    setBatch,
    selectDay,
    dialog,
    pendingWrite,
    revision,
    dash,
    refreshFailed,
    canDisplay,
    data,
    m,
    today,
    rows,
    accounts,
    items,
    cats,
    due,
    alertCount,
    scope,
    setScope,
    selecting,
    setSelecting,
    showFilters,
    setShowFilters,
    togglePick,
    limit,
    setLimit,
    manualCategory,
    setManualCategory,
    pdfImport,
    recent,
    prefs,
    names,
    journal,
    reaction,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;

function useReaction(
  tab: number,
  hidden: boolean,
  motion: string,
  current: boolean,
  version: number,
  report?: Report,
) {
  const [reaction, reactTo] = useState<number>();

  useEffect(() => {
    if (
      tab !== 0 ||
      hidden ||
      motion === "hide" ||
      !current ||
      report?.stale ||
      report?.mood === 4 ||
      report?.mood === 6 ||
      document.hidden
    )
      return;
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>;
    const load = setTimeout(
      () =>
        api<{ mood: number | null }>("reactions/claim", {})
          .then((r) => {
            if (!cancelled && r.mood) {
              reactTo(r.mood);
              timer = setTimeout(() => reactTo(undefined), 4000);
            }
          })
          .catch(() => {}),
      150,
    );
    return () => {
      cancelled = true;
      clearTimeout(load);
      clearTimeout(timer);
      reactTo(undefined);
    };
  }, [tab, hidden, motion, current, version, report?.mood, report?.stale]);

  return reaction;
}
