import type { Report, Row } from "./schema";

export interface Revision {
  version: number;
  modified: string;
  section: string;
  entity: string;
  previous?: Partial<Row>;
  current_data?: Partial<Row>;
}

export type Stage = {
  name: string;
  date: string;
  category: string;
  cover: string;
  amount: string;
};

export type Draft = Partial<{
  id: string;
  kind: string;
  name: string;
  status: string;
  overdue: boolean;
  category: string;
  account: string;
  date: string | null;
  goal: string;
  route: string;
  itemId: string;
  incoming: boolean;
  split: boolean;
  original: string;
  peer: string;
  password: string;
  left: number;
  fact: number;
  amount: string;
  funded: string;
  first: string;
  second: string;
  cover: string;
  allocated: string;
  opening: string;
  bank_balance: string;
  target: string;
  debt: string;
  loanMonthly: string;
  loanDate: string;
  loanRate: string;
  loanMode: "auto" | "manual";
  loanExtra: string;
  last_payment: string;
  loan_end: string;
  deadline: string | null;
  checked: string | null;
  raised: boolean;
  parts: Row["parts"];
  advanceAmount: string;
  advanceDate: string;
  start: string;
  save_date: string | null;
  priority: number | string;
  frequency: string;
  list: string;
  interval: number | string;
  newDate: string;
  partial: boolean;
  reserve: string;
  fromMonthReview: boolean;
  reserveGoals: { id: string; name: string; balance: string }[];
  included: Record<string, Record<string, boolean>>;
  after: Record<string, boolean>;
  zone: string;
  freshness: number | string;
  calc: boolean;
  both: boolean;
  km100: string;
  liters100: string;
  price: string;
  extra: string;
  file: File;
  total_in: string;
  total_out: string;
  profile_name: string;
  decisions: Record<string, string>;
  links: Record<string, string>;
  reopen: boolean;
  keep_edited: boolean;
  sheet: number | string;
  header: number | string;
  categories: string[];
  warn: string[];
  archived: string[];
  offset: number;
  take: number;
  season: number;
  time: number | string;
  payments: { date: string; amount: string }[];
  lines: Stage[];
}> & { [field: string]: unknown };

export type ImportRow = {
  id: string;
  name: string;
  date: string;
  time?: string;
  amount: number;
  category: string;
  line: number;
  page?: number;
  candidate?: string;
  duplicate?: boolean;
  same_import?: boolean;
  existing_name?: string;
  matches?: { id: string; name: string }[];
  transfers?: Row[];
  sources?: string[];
};

export type Batch = {
  id: string;
  account: string;
  income: number;
  out: number;
  verified: boolean;
  applied?: boolean;
  period?: string[];
  closed?: string[];
  rows: ImportRow[];
};

export type Preview = {
  total?: number;
  reserve?: number;
  available?: number;
  forecast?: number;
  day_budget?: Report["day_budget"];
  daily?: number;
  variable?: number;
  salary?: string | null;
  salary_daily?: number | null;
  balances?: { id: string; balance: number | null }[];
  reviews?: {
    id: string;
    calculated: number | null;
    difference: number | null;
    rows: { id: string; name: string; included: boolean; amount: number }[];
  }[];
  items?: { id: string; suggested?: number; amount: number }[];
  free?: number;
  months?: { month: string; before: number; after: number }[];
  changes?: (
    | {
        id: string;
        date: string;
        name: string;
        before: string;
        category: string;
      }
    | {
        month: string;
        count: number;
        before: number;
        after: number;
        old_free: number;
        free: number;
      }
  )[];
};
