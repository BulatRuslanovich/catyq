import type { Draft } from "./models";
import type { LucideIcon } from "lucide-react";

export type Controls = {
  cash: (v: number | null | undefined) => string;
  fmt: (
    s: string | null | undefined,
    opts?: Intl.DateTimeFormatOptions,
  ) => string;
  monthName: (s: string) => string;
  line: (
    s: string,
    n: string | number | null | undefined,
    fn?: (() => void) | undefined,
  ) => React.ReactNode;
  open: (s: string, data?: Draft) => void;
  row: (
    id: string,
    Icon: LucideIcon,
    name: string,
    sub: string,
    n: number | string | null | undefined,
    fn: () => void,
    bar?: number,
    warn?: boolean,
  ) => React.ReactNode;
  primary: (s: string, fn?: (() => void) | undefined) => React.ReactNode;
  buttons: (
    o: Record<string, string>,
    v: string | undefined,
    fn: (x: string) => void,
  ) => React.ReactNode;
  artwork: (index: number) => false | React.ReactNode;
  acc: (id?: string | undefined) => string;
  balance: (id: string) => number | null | undefined;
  amount: (n: number | null | undefined) => string;
};

export type Fields = {
  f: Draft;
  form: React.Dispatch<React.SetStateAction<Draft>>;
  put: (k: string, v: unknown) => void;
  select: (
    k: string,
    label: string,
    options: string[] | Record<string, string>,
  ) => React.ReactNode;
  field: (
    k: string,
    label: string,
    type?: string,
    required?: boolean,
    placeholder?: string,
  ) => React.ReactNode;
  toggle: (k: string, label: string) => React.ReactNode;
  submit: (label: string) => React.ReactNode;
};
