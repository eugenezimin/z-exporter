// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { waitUntil, withTimeout } from "../src/util/async";

describe("withTimeout", () => {
  it("passes through a promise that settles in time", async () => {
    await expect(withTimeout(Promise.resolve(7), 50, "late")).resolves.toBe(7);
  });

  it("rejects with the message when the promise takes too long", async () => {
    await expect(withTimeout(new Promise(() => undefined), 20, "too slow")).rejects.toThrow("too slow");
  });
});

describe("waitUntil", () => {
  it("resolves once the condition holds", async () => {
    let calls = 0;
    await waitUntil(async () => ++calls >= 3, { intervalMs: 1, timeoutMs: 1000, message: "never" });
    expect(calls).toBe(3);
  });

  it("rejects with the message when the condition never holds", async () => {
    await expect(waitUntil(async () => false, { intervalMs: 1, timeoutMs: 20, message: "gave up" })).rejects.toThrow("gave up");
  });
});
