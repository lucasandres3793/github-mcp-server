import { beforeEach, describe, expect, it, vi } from "vitest";
import { withRetry } from "../src/retry.js";
import { githubError } from "./helpers.js";

const rateLimit = githubError(403, { "x-ratelimit-remaining": "0" });

// Una espera falsa: registra los milisegundos y no espera de verdad
const sleep = vi.fn(async (_ms: number) => {});
const waits = () => sleep.mock.calls.map(([ms]) => ms);

beforeEach(() => {
  sleep.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("withRetry", () => {
  it("se recupera si GitHub vuelve a responder", async () => {
    const operation = vi.fn().mockRejectedValueOnce(rateLimit).mockResolvedValue("ok");
    await expect(withRetry(operation, { sleep })).resolves.toBe("ok");
    expect(operation).toHaveBeenCalledTimes(2);
    expect(waits()).toEqual([1000]);
  });

  it("espera 1, 2 y 4 segundos y después se rinde", async () => {
    const operation = vi.fn().mockRejectedValue(rateLimit);
    await expect(withRetry(operation, { sleep })).rejects.toBe(rateLimit);
    expect(operation).toHaveBeenCalledTimes(4);
    expect(waits()).toEqual([1000, 2000, 4000]);
  });

  it.each([
    ["401", githubError(401)],
    ["400", githubError(400)],
    ["403 por permisos", githubError(403, { "x-ratelimit-remaining": "4999" })],
    ["429: la consigna pide reintentar solo el 403", githubError(429)],
    ["500", githubError(500)],
  ])("no reintenta ante un %s", async (_caso, error) => {
    const operation = vi.fn().mockRejectedValue(error);
    await expect(withRetry(operation, { sleep })).rejects.toBe(error);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
