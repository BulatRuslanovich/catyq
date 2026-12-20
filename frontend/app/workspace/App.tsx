import { useQueryClient } from "@tanstack/react-query";
import { createActions } from "./actions";
import { useControls } from "./controls";
import { dashboard } from "./dashboard";
import { Dialog } from "./dialogs/Dialog";
import { Login } from "./Login";
import { Navigation } from "./Navigation";
import { planEditor } from "./planEditor";
import { Setup } from "./Setup";
import { Tabs } from "./Tabs";
import { useEditor } from "./useEditor";
import { useWorkspace } from "./useWorkspace";

export function App() {
  const query = useQueryClient();
  const workspace = useWorkspace();
  const editor = useEditor(workspace);
  const state = { ...workspace, ...editor };

  const controls = useControls(state);
  const screen = { ...state, ...controls };
  const { shell } = controls;
  const { data, canDisplay, names } = workspace;

  if (!data || !canDisplay) return shell(<Login model={screen} />);

  const budget = { ...screen, ...planEditor(screen, data) };
  if (data.setup) return shell(<Setup model={budget} />);

  const model = dashboard({ ...budget, ...createActions(budget, data, query) });

  return shell(
    <>
      <div className="layout">
        <Navigation model={model} />
        <Tabs model={model} />
      </div>
      <datalist id="categories">
        {names.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </datalist>
      <Dialog model={model} />
    </>,
  );
}
