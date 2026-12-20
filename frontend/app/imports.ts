import { api } from "./api";
import { cents } from "./money";
import type { Draft, Batch } from "./models";

type Job =
  | { status: "processing"; id: string }
  | { status: "error"; message: string }
  | (Batch & { status?: "ready" });

export async function upload(f: Draft, pdfImport: boolean) {
  if (!f.file || !f.account) throw Error("Выберите счёт и файл");
  const { account, file, total_in, total_out, ...settings } = f;
  const profile = pdfImport
    ? {}
    : {
        ...settings,
        header: Number(f.header) || 0,
        sheet: Number(f.sheet) || 0,
        total_in: total_in ? cents(total_in) : null,
        total_out: total_out ? cents(total_out) : null,
      };
  let res = await api<Job>(
    "imports?async=1&account=" +
      encodeURIComponent(account ?? "") +
      "&profile=" +
      encodeURIComponent(JSON.stringify(profile)),
    file,
  );
  while (res.status === "processing") {
    await new Promise((resolve) => setTimeout(resolve, 500));
    res = await api<Job>("imports/" + res.id);
  }
  if (res.status === "error") throw Error(res.message);
  return res;
}
