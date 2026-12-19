import { useQuery } from "@tanstack/react-query";
import { api, ApiError, getDashboard, NetworkError } from "./api";
import type { Report } from "./schema";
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
export function useComparison(compare: string, cutoff: string, modal: string) {
  return useQuery({
    queryKey: ["compare", compare, cutoff],
    queryFn: () => api<Report>("reports?month=" + compare + "&days=" + cutoff),
    enabled: !!compare && modal === "Отчёты",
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
