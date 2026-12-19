import { z } from "zod";

const version = z.int().nonnegative();
export const receipt = z.object({ version });
export const requestStatus = z.object({ version: version.nullable() });
const errorBody = z.object({
  code: z.int(),
  field: z.string(),
  message: z.string(),
});

const transaction = z.looseObject({
  date: z.iso.date(),
  account: z.string().min(1),
  amount: z
    .int()
    .min(-10000000000)
    .max(10000000000)
    .refine((n) => n !== 0),
  kind: z.enum(["expense", "income", "transfer", "refund", "unknown"]),
});
export const transactionRequest = z.object({
  version,
  data: transaction.refine(
    (t) =>
      t.kind === "transfer" ||
      (t.kind === "expense" ? t.amount < 0 : t.amount > 0),
  ),
});
const row = transaction.extend({
  id: z.string().min(1),
  name: z.string(),
  category: z.string(),
});
const records = z.array(z.looseObject({}));
const common = z.looseObject({
  version,
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  today: z.iso.date(),
  book: z.looseObject({
    accounts: z.array(
      z.looseObject({ id: z.string().min(1), name: z.string() }),
    ),
  }),
  plan: z.looseObject({
    items: records,
    limits: z.record(z.string(), z.int()),
    target: z.int(),
  }),
  imports: records,
  backup_stale: z.boolean(),
  backup_verified_at: z.iso.datetime({ offset: true }).nullable().optional(),
});
export const dashboard = z.union([
  common.extend({ setup: z.literal(true) }),
  common.extend({
    setup: z.literal(false).optional(),
    server_date: z.iso.date(),
    days: z.int().min(1).max(31),
    daily: z.int(),
    available: z.int(),
    free: z.int(),
    gross: z.int(),
    actual: z.int(),
    rows: z.array(row),
    items: records,
    categories: records,
    balances: records,
    alerts: z.array(z.string()),
    projection: z.array(z.int()),
  }),
]);

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public field: string,
  ) {
    super(message);
  }
}

export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  key = "",
) {
  const r = await fetch("/api/v1/" + path, {
    method,
    cache: "no-store",
    headers: { "X-Catyq": "1", ...(key ? { "Idempotency-Key": key } : {}) },
    body: body instanceof File ? body : JSON.stringify(body),
  });
  if (!r.ok) {
    const error = errorBody.safeParse(await r.json().catch(() => null)).data;
    throw new ApiError(
      r.status,
      error?.message || "Ошибка запроса",
      error?.field || "",
    );
  }
  return r.json();
}

function decode<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw Error("Некорректный ответ сервера");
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
