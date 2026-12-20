import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useRef } from "react";
import { shortcuts } from "../budgetRequests";
import { api, ApiError, saveChange } from "../api";
import type { Draft, Preview } from "../models";
import { cents } from "../money";
import { uid } from "./labels";
import type { Workspace } from "./useWorkspace";

export function useEditor(workspace: Workspace) {
  const query = useQueryClient();
  const {
    month,
    modal,
    set,
    f,
    setDraft,
    err,
    busy,
    wait,
    show,
    pick,
    batch,
    setBatch,
    dialog,
    pendingWrite,
    revision,
    dash,
    canDisplay,
    data,
    m,
    setSelecting,
    setManualCategory,
  } = workspace;
  // A slow preview must never validate a newer draft or another dialog.
  const draftVersion = useRef(0);

  const form = (next: React.SetStateAction<Draft>) => {
    draftVersion.current++;
    setDraft(next);
  };

  const previewData = async (path: string, payload: unknown, month = m) => {
    const version = draftVersion.current;
    const result = await api<Preview>(path + "?month=" + month, {
      version: data?.setup ? data.version : revision.current,
      data: payload,
    });
    if (version === draftVersion.current) show(result);
  };

  const put = (k: string, v: unknown) => {
    if (
      data?.setup ||
      shortcuts.includes(modal) ||
      modal === "Сверка счетов" ||
      modal === "Бюджет"
    )
      show(undefined);
    form((old) => ({
      ...old,
      [k]: v,
      ...((modal === "Операция" ||
        modal === "Досрочное погашение" ||
        modal === "Расход из резерва") &&
      (k === "account" || k === "date")
        ? { alreadyIncluded: false }
        : {}),
      ...(modal === "Сверка счетов" && k === "date" ? { included: {} } : {}),
    }));
  };

  const open = (s: string, data: Draft = {}) => {
    revision.current = dash.data?.version ?? 0;
    err("");
    form(data);
    show(undefined);
    set(s);
    setManualCategory(false);
    dialog.current?.scrollTo(0, 0);
  };

  const close = () => {
    pendingWrite.current = null;
    set("");
    err("");
    setBatch(undefined);
    form({});
  };

  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal, canDisplay]);

  useEffect(() => {
    if (batch) dialog.current?.scrollTo(0, 0);
  }, [batch]);

  useEffect(() => {
    if (dash.error instanceof ApiError && dash.error.status === 401) {
      query.removeQueries({ type: "inactive" });
      // Discard the active report too, before a later failed refresh can reuse it.
      if (data)
        void query.resetQueries({
          queryKey: ["dashboard", month],
          exact: true,
        });
      close();
      show(undefined);
    }
  }, [dash.error, data, month]);

  const action = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    wait(true);
    err("");
    try {
      await fn();
    } catch (e) {
      err(e instanceof Error ? e.message : "Ошибка запроса");
      if (e instanceof ApiError && e.status === 401 && data?.version != null)
        location.reload();
      if (e instanceof ApiError && e.status === 409) await dash.refetch();
    } finally {
      wait(false);
    }
  };

  const write = async (path: string, data: unknown = {}, method = "POST") => {
    const url = path + "?month=" + m;
    const body = {
      version: modal ? revision.current : (dash.data?.version ?? 0),
      data,
    };
    const fingerprint = JSON.stringify([method, url, body]);
    if (pendingWrite.current?.fingerprint !== fingerprint)
      pendingWrite.current = { fingerprint, key: uid() };
    const receipt = await saveChange(
      url,
      body,
      method,
      pendingWrite.current.key,
    );
    close();
    setSelecting(false);
    pick([]);
    await query.invalidateQueries();
    if (
      path === "reconcile" &&
      f.fromMonthReview &&
      query.getQueryData<{ version: number }>(["dashboard", month])?.version ===
        receipt.version
    ) {
      open("Сверка месяца");
      revision.current = receipt.version;
    }
    if (path === "setup") window.scrollTo(0, 0);
  };

  const eventData = () => eventPayload(f);

  useEffect(() => {
    if (modal !== "Планирование") return;
    let active = true;
    show(undefined);
    const timer = setTimeout(async () => {
      try {
        const data = eventPayload(f);
        if (!data.name) data.name = "Событие";
        const r = await api<Preview>("scenarios/preview?month=" + m, {
          version: revision.current,
          data,
        });
        if (active) {
          show(r);
          err("");
        }
      } catch (e) {
        if (active) err(e instanceof Error ? e.message : "Ошибка запроса");
      }
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [modal, f, m]);

  return {
    draftVersion,
    form,
    previewData,
    put,
    open,
    close,
    action,
    write,
    eventData,
  };
}

export type Editor = ReturnType<typeof useEditor>;

const eventPayload = (f: Draft) => ({
  ...f,
  id: f.id || "preview",
  date: f.date || null,
  amount: cents(f.amount),
  cover: cents(f.cover),
  funded: f.goal ? cents(f.funded) : 0,
  trip: f.calc
    ? {
        km100: cents(f.km100),
        liters100: cents(f.liters100),
        price: cents(f.price),
        extra: cents(f.extra),
        both: !!f.both,
      }
    : null,
});
