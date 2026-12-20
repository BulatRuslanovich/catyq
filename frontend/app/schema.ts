import { z } from "zod";

const version = z.int().nonnegative();
export const receipt = z.object({ version });
export const requestStatus = z.object({ version: version.nullable() });
export const errorBody = z.object({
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
  final_payment: z.boolean().optional(),
  from_reserve: z.boolean().optional(),
  after_check: z.boolean().nullish(),
  note: z.string().optional(),
  item: z.string().optional(),
  funded: z.int().optional(),
  goal: z.string().optional(),
  original: z.string().optional(),
  peer: z.string().optional(),
  parts: z
    .array(
      z.looseObject({
        amount: z.int(),
        category: z.string(),
        item: z.string().optional(),
      }),
    )
    .optional(),
});

const text = z.string(),
  money = z.int(),
  flag = z.boolean();
const account = z.looseObject({
  id: text.min(1),
  name: text,
  kind: text,
  opening: money.nullish(),
  bank_balance: money.nullish(),
  checked: text.nullish(),
  checks: z.record(text, z.unknown()).optional(),
  date: text.nullish(),
});
const planned = z.looseObject({
  id: text,
  name: text,
  kind: text,
  amount: money,
  date: text.nullish(),
  dates: z.array(text).optional(),
  frequency: text.optional(),
  interval: money.optional(),
  status: text.optional(),
  category: text.optional(),
  account: text.optional(),
  route: text.optional(),
  cover: money.optional(),
  funded: money.optional(),
  trip: z
    .looseObject({
      both: flag,
      km100: money,
      liters100: money,
      price: money,
      extra: money,
    })
    .nullish(),
});
const item = planned.extend({
  estimate: money.optional(),
  left: money,
  fact: money,
  overdue: flag.optional(),
});
const plan = z.looseObject({
  items: z.array(planned),
  limits: z.record(text, money),
  target: money,
  limits_since: text.nullish(),
  save_date: text.nullish(),
  closed: flag.optional(),
});
const category = z.looseObject({
  name: text,
  left: money,
  limit: money,
  spent: money,
  used: money,
  over: money.default(0),
});
const goal = z.looseObject({
  id: text,
  name: text,
  amount: money,
  allocated: money.optional(),
  balance: money,
});
const common = z.looseObject({
  version,
  month: text.regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  today: z.iso.date(),
  plan,
  book: z.looseObject({
    accounts: z.array(account),
    reserve: money.optional(),
    reserve_account: text.optional(),
    partial: flag,
    schedules: plan,
    profiles: z.record(text, z.record(text, z.unknown())),
    preferences: z.looseObject({
      favorite: text.optional(),
      archived: z.array(text),
      warn: z.array(text),
      categories: z.array(text).optional(),
    }),
    loan_end: text.optional(),
    loan_monthly: money.nullish(),
    loan_rate_bps: money.nullish(),
    raised: flag.optional(),
    debt: money.nullish(),
    last_payment: money.nullish(),
    loan_payments: z.array(z.object({ date: text, amount: money })),
    rules: z.array(
      z.looseObject({ name: text, category: text, disabled: flag.optional() }),
    ),
  }),
  imports: z.array(
    z.looseObject({
      id: text,
      created: text,
      count: money,
      account: text,
      applied: flag,
    }),
  ),
});
const budgetEntry = z.object({
  id: text,
  name: text,
  date: z.iso.date(),
  amount: money,
});
export const dayBudget = z.object({
  days: money.min(1),
  end: z.iso.date(),
  after_reserve: money,
  pending: money,
  available: money,
  expected: money,
  balance: money,
  opening: money,
  guide: money,
  limit: money,
  spent: money,
  remaining: money,
  over: money,
  without_income: money,
  projected: money,
  transfer: money,
  usage: money.min(0).max(100),
  tomorrow: money.nullable(),
  risk: z.object({ date: z.iso.date(), amount: money }).nullable(),
  events: z.array(budgetEntry),
  late: z.array(budgetEntry),
});
const balanceChange = z.object({
  label: text,
  from: money.nullable(),
  to: money.nullable(),
});
export const balanceHistory = z.object({
  items: z.array(
    z.object({
      version: version.positive(),
      created: z.iso.datetime({ offset: true }),
      reason: text.min(1),
      amounts: z.array(balanceChange).min(1),
    }),
  ),
  next: version.positive().nullable(),
});

export const report = common.extend({
  undo: z
    .object({
      description: text.min(1),
      created: z.iso.datetime({ offset: true }),
      month: text.optional(),
      transactions: money.nonnegative(),
      operation: z
        .object({ name: text, date: z.iso.date(), amount: money })
        .optional(),
      amounts: z.array(balanceChange),
    })
    .optional(),
  setup: z.literal(false).optional(),
  server_date: z.iso.date(),
  days: money.min(1).max(31),
  total: money.optional(),
  reserve: money.optional(),
  allocated: money.optional(),
  card: money.nullish(),
  salary: z.iso.date().nullish(),
  salary_days: money.nullish(),
  salary_balance: money.nullish(),
  salary_daily: money.nullish(),
  partial_month: flag.optional(),
  unknown_accounts: money.optional(),
  day_budget: dayBudget.nullable(),
  loan_paid: money.optional(),
  daily: money,
  available: money,
  free: money,
  gross: money,
  actual: money,
  rows: z.array(row),
  items: z.array(item),
  categories: z.array(category),
  balances: z.array(
    z.looseObject({
      id: text,
      balance: money.nullable(),
      difference: money.nullable(),
      checked: z.iso.date().optional(),
    }),
  ),
  alerts: z.array(text),
  upcoming: z
    .array(
      z.object({
        id: text,
        name: text,
        date: z.iso.date(),
        left: money.positive(),
        days: money.min(0).max(30),
      }),
    )
    .optional(),
  projection: z.array(money),
  flow: z.array(
    z.object({
      date: text,
      balance: money.nullable(),
      income: money,
      out: money,
      spending: money.optional(),
      projected_balance: money.optional(),
      projected_low: money.optional(),
      low: money.nullable(),
      warnings: z.array(z.object({ account: text, missing: money })),
    }),
  ),
  timeline: z.array(
    z.object({
      month: text,
      deposit: money,
      purchases: money,
      final_loan: flag.optional(),
    }),
  ),
  goals: z.array(goal),
  category_names: z.array(text),
  spent: z.record(text, money),
  cash: money.nullish(),
  low: money.nullish(),
  shortage: z.object({ date: text, amount: money }).nullish(),
  as_of: text.optional(),
  last_import: text.nullish(),
  next: text.nullish(),
  stale: flag.optional(),
  two: z.array(money),
  three: z.array(money),
  average: money,
  capital: money,
  expected: money,
  forecast: money,
  freshness: money,
  funded: money,
  hour: money,
  mood: money,
  loan_hint: z
    .object({
      saved: money.nonnegative(),
      target: money.nonnegative(),
      percent: z.int().min(0).max(100).nullable(),
    })
    .refine((h) => (h.target === 0) === (h.percent === null))
    .optional(),
  card_hint: z.object({ card: money, available: money.positive() }).optional(),
  payday_hint: z
    .object({
      days: z.literal(7),
      average: money.positive(),
      remaining: money,
    })
    .optional(),
  category_hint: z
    .object({
      category: text.trim().min(1),
      days: z.int().min(1).max(31),
      months: z.int().min(1).max(3),
      amount: money.positive(),
      average: money.positive(),
      percent: z
        .int()
        .min(-100)
        .refine((p) => p !== 0),
    })
    .optional(),
  pending: money,
  previous_capital: money,
  received: money,
  result: money,
  saved: money,
  target: money,
  unassigned: money,
  variable: money,
});
export const dashboard = z.union([
  common.extend({ setup: z.literal(true) }),
  report,
]);

export type Report = z.infer<typeof report>;

export type Plan = z.infer<typeof plan>;

export type Item = z.infer<typeof item>;

export type Row = z.infer<typeof row>;

export type Account = z.infer<typeof account>;

export type Goal = z.infer<typeof goal>;

export type Category = z.infer<typeof category>;

const spendingPeriod = z
  .object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    daily: z.array(money).min(1).max(31),
    activity: flag,
    partial: flag,
    gross: money,
    received: money,
    average: money,
    result: money,
    saved: money,
    spent: z.record(text, money),
    merchants: z
      .array(
        z.object({
          name: text,
          amount: money.positive(),
          count: money.positive(),
        }),
      )
      .optional(),
  })
  .refine((p) => p.daily.reduce((sum, n) => sum + n, 0) === p.gross);
export const comparison = z.object({
  selected: spendingPeriod,
  comparison: spendingPeriod,
  history: z
    .array(
      z.object({
        month: text,
        date: z.iso.date(),
        total: money,
        capital: money,
        partial: flag,
      }),
    )
    .optional(),
});

export type SpendingPeriod = z.infer<typeof spendingPeriod>;

export type CapitalPoint = NonNullable<
  z.infer<typeof comparison>["history"]
>[number];
