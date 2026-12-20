// The static export displays its loading screen even when a required script
// fails. Report that failure at navigation time, before waiting for UI controls.
export async function loadApp(page, { reload = false } = {}) {
  const errors = [];
  const failed = (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/_next/static/")) {
      errors.push(`${url.pathname}: ${request.failure().errorText}`);
    }
  };
  const response = (result) => {
    const path = new URL(result.url()).pathname;
    if (path.startsWith("/_next/static/") && result.status() >= 400) {
      errors.push(`${path}: HTTP ${result.status()}`);
    }
  };
  page.on("requestfailed", failed);
  page.on("response", response);
  try {
    const document = await (reload ? page.reload() : page.goto("/"));
    if (!document?.ok())
      throw Error(`App document: HTTP ${document?.status()}`);
    if (errors.length) throw Error(errors.join("\n"));
  } finally {
    page.off("requestfailed", failed);
    page.off("response", response);
  }
}
