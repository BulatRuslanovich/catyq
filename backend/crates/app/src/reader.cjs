// No preopened folders, environment, arguments, or network handles.
const { WASI } = require("node:wasi");
const wasi = new WASI({ version: "preview1", args: [], env: {}, preopens: {} });
const mod = new WebAssembly.Module(
  require("node:fs").readFileSync(process.argv[1]),
);
const bindings = wasi.getImportObject();
for (const name of Object.keys(bindings.wasi_snapshot_preview1)) {
  if (name.startsWith("sock_") || name.startsWith("path_"))
    bindings.wasi_snapshot_preview1[name] = () => 76;
}
process.exitCode = wasi.start(new WebAssembly.Instance(mod, bindings));
