import assert from "node:assert/strict";

export function testConfig(env = process.env) {
  assert.ok(env.CATYQ_TEST_API, "CATYQ_TEST_API is required");
  assert.ok(env.CATYQ_TEST_PASSWORD, "CATYQ_TEST_PASSWORD is required");
  const url = new URL(env.CATYQ_TEST_API);
  assert.ok(
    ((url.protocol === "http:" && url.hostname === "127.0.0.1") ||
      (url.protocol === "https:" &&
        url.hostname === "localhost" &&
        env.NODE_EXTRA_CA_CERTS)) &&
      url.port &&
      url.port !== "8787" &&
      url.pathname === "/api/v1/" &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password,
    "Use a disposable server at http://127.0.0.1:<test port>/api/v1/",
  );
  return { endpoint: url.href, password: env.CATYQ_TEST_PASSWORD };
}
