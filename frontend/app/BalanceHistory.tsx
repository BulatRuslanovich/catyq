import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Controls } from "./controls";
import { balanceHistory } from "./schema";

export const historyTitle = "История остатков и резерва";

export function BalanceHistory({
  version,
  cash,
}: {
  version: number;
  cash: Controls["cash"];
}) {
  const history = useInfiniteQuery({
    queryKey: ["balance-history", version],
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }) => {
      const cursor = pageParam === null ? "" : "?before=" + pageParam;
      return balanceHistory.parse(await api("history/balances" + cursor));
    },
    getNextPageParam: (last) => last.next,
    retry: false,
  });
  const entries = history.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <div className="balance-history">
      <small>Все месяцы · Суммы до и после изменения в бюджете</small>
      {entries.map((item) => (
        <article className="history" key={item.version}>
          <small>
            <time dateTime={item.created}>
              {new Date(item.created).toLocaleString("ru", {
                dateStyle: "long",
                timeStyle: "short",
              })}
            </time>{" "}
            · № {item.version}
          </small>
          <b>{item.reason}</b>
          {item.amounts.map(({ label, from, to }, index) => (
            <div className="balance-change" key={index}>
              <span>{label}</span>
              <span>
                {cash(from)} → <strong>{cash(to)}</strong>
              </span>
            </div>
          ))}
        </article>
      ))}
      {history.isPending || history.isFetchingNextPage ? (
        <p role="status">Загружаем историю…</p>
      ) : history.isError ? (
        <>
          <p role="alert">Не удалось загрузить историю.</p>
          <button
            type="button"
            className="outline"
            onClick={() =>
              history.isFetchNextPageError
                ? history.fetchNextPage()
                : history.refetch()
            }
          >
            Повторить
          </button>
        </>
      ) : history.hasNextPage ? (
        <button
          type="button"
          className="outline"
          onClick={() => history.fetchNextPage()}
        >
          Показать более ранние изменения
        </button>
      ) : (
        !entries.length && <p>Остатки и резерв ещё не менялись.</p>
      )}
    </div>
  );
}
