import { ImportForm } from "../../ImportForm";
import type { DashboardModel } from "../dashboard";
import { fmt } from "../../dates";

type Model = Pick<
  DashboardModel,
  | "modal"
  | "busy"
  | "preview"
  | "show"
  | "batch"
  | "accounts"
  | "pdfImport"
  | "action"
  | "write"
  | "controls"
  | "fields"
  | "d"
  | "b"
>;

export function ImportsDialogs({ model }: { model: Model }) {
  const {
    modal,
    busy,
    preview,
    show,
    batch,
    accounts,
    pdfImport,
    action,
    write,
    controls,
    fields,
    d,
    b,
  } = model;
  const { acc, primary, line } = controls;
  const { f, toggle } = fields;
  return (
    <>
      {" "}
      {modal === "Выписка" && (
        <ImportForm
          {...{
            batch,
            b,
            accounts,
            pdfImport,
            busy,
            show,
            preview,
            fields,
            controls,
          }}
        />
      )}
      {modal === "История импорта" && (
        <>
          {!d.imports.length && <p>Пока нет загруженных выписок</p>}
          {toggle(
            "keep_edited",
            "При отмене сохранить изменённые вручную операции",
          )}
          {d.imports.map((r) => (
            <div key={r.id}>
              {line(
                acc(r.account) + " · " + fmt(r.created.slice(0, 10)),
                r.count + " строк",
              )}
              {r.applied &&
                primary(
                  "Отменить импорт",
                  () =>
                    confirm("Отменить этот импорт?") &&
                    action(() =>
                      write("imports/" + r.id + "/undo", {
                        keep_edited: !!f.keep_edited,
                      }),
                    ),
                )}
            </div>
          ))}
        </>
      )}
    </>
  );
}
