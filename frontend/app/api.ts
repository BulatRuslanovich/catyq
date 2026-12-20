import { z } from "zod";
import {
  dashboard,
  dayBudget,
  errorBody,
  transactionRequest,
  receipt,
  requestStatus,
} from "./schema";

export {
  dashboard,
  transactionRequest,
  receipt,
  requestStatus,
} from "./schema";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public field: string,
  ) {
    super(message);
  }
}

export class InvalidResponseError extends Error {}

export class NetworkError extends Error {}

export async function api<T = unknown>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  key = "",
): Promise<T> {
  const r = await fetch("/api/v1/" + path, {
    method,
    cache: "no-store",
    headers: { "X-Catyq": "1", ...(key ? { "Idempotency-Key": key } : {}) },
    body: body instanceof File ? body : JSON.stringify(body),
  }).catch((error) => {
    if (error instanceof TypeError)
      throw new NetworkError(
        "Нет подключения к серверу. Проверьте связь и повторите попытку.",
        { cause: error },
      );
    throw error;
  });
  if (!r.ok) {
    const error = errorBody.safeParse(await r.json().catch(() => null)).data;
    throw new ApiError(
      r.status,
      error?.message || "Ошибка запроса",
      error?.field || "",
    );
  }
  const value = await r.json();
  if (/^(setup|budget|reconcile|scenarios)\/preview/.test(path)) {
    decode(dayBudget.nullable(), value?.day_budget);
  }
  return value;
}

function decode<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new InvalidResponseError("Некорректный ответ сервера");
  return result.data;
}

export async function getDashboard(month: string) {
  return decode(
    dashboard,
    await api("dashboard" + (month ? "?month=" + month : "")),
  );
}

export async function saveChange(
  path: string,
  body: { version: number; data: unknown },
  method: string,
  key: string,
) {
  if (!key) throw Error("Нужен ключ операции");
  if (
    path.split("?")[0] === "transactions" &&
    !transactionRequest.safeParse(body).success
  )
    throw Error("Проверьте сумму, дату и счёт операции");

  const submit = async () =>
    decode(receipt, await api(path, body, method, key));

  try {
    return await submit();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // A disconnected request can still commit. Only replay this exact change.
    const status = decode(
      requestStatus,
      await api("requests/" + encodeURIComponent(key)),
    );
    return status.version === null ? submit() : { version: status.version };
  }
}
