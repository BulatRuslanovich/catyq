import { useQuery } from "@tanstack/react-query";
import { api, ApiError, getDashboard, NetworkError } from "./api";
import { comparison } from "./schema";
import type { Revision } from "./models";

export function temporaryFailure(error: unknown) {
  return (
    error instanceof NetworkError ||
    (error instanceof ApiError && error.status >= 500)
  );
}

export function useDashboard(month: string) {
  return useQuery({
    queryKey: ["dashboard", month],
    queryFn: () => getDashboard(month),
    retry: false,
    refetchInterval: ({ state }) =>
      !state.error || (state.data && temporaryFailure(state.error))
        ? 60000
        : false,
  });
}

export function useComparison(
  month: string,
  compare: string,
  version: number,
  today: string,
) {
  return useQuery({
    queryKey: ["compare", month, compare, version, today],
    queryFn: async () =>
      comparison.parse(
        await api(
          "reports/comparison?" + new URLSearchParams({ month, compare }),
        ),
      ),
    enabled: !!compare,
    retry: false,
  });
}

export function useHistory(
  version: number | undefined,
  offset: number | undefined,
  modal: string,
  hidden: boolean,
) {
  return useQuery({
    queryKey: ["history", version, offset],
    queryFn: () => api<Revision[]>("history?offset=" + (offset || 0)),
    enabled: modal === "Журнал изменений" && !hidden,
  });
}
