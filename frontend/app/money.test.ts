import { test, expect } from "vitest";
import { cents, rub } from "./money";
test("Копейки", () => {
  expect(cents("309,89")).toBe(30989);
  expect(cents("90.11")).toBe(9011);
  expect(rub(54230)).toBe("542,30 ₽");
  expect(() => cents("0.009")).toThrow();
});
