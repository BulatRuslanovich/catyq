import test from "node:test";
import assert from "node:assert/strict";
import { testConfig } from "./test-api.mjs";

test("HTTP tests require a dedicated loopback address and password", () => {
  const valid = {
    CATYQ_TEST_API: "http://127.0.0.1:48921/api/v1/",
    CATYQ_TEST_PASSWORD: "test",
  };
  assert.equal(testConfig(valid).endpoint, valid.CATYQ_TEST_API);
  assert.throws(() => testConfig({ ...valid, CATYQ_TEST_PASSWORD: "" }));
  for (const address of [
    "",
    "http://127.0.0.1:8787/api/v1/",
    "http://example.org:9000/api/v1/",
    "http://127.0.0.1:9000/",
  ]) {
    assert.throws(() => testConfig({ ...valid, CATYQ_TEST_API: address }));
  }
});
