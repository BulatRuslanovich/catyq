import { afterEach, expect, test, vi } from "vitest";
import { uid } from "./labels";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("LAN HTTP can create unique request keys without crypto.randomUUID", () => {
  vi.stubGlobal("crypto", {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  });
  const ids = new Set(Array.from({ length: 64 }, () => uid()));
  expect(ids.size).toBe(64);
  for (const id of ids) {
    expect(id).toMatch(
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
  }
});

test("secure contexts still use native UUIDs", () => {
  vi.stubGlobal("crypto", { randomUUID: () => "from-browser" });
  expect(uid()).toBe("from-browser");
});
