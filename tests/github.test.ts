import { afterEach, expect, it, vi } from "vitest";
import { createGitHubClient } from "../src/github.js";
import { repoOk } from "./helpers.js";

const respond = (data: unknown, status: number, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("el cliente de GitHub usa el retry ante un rate limit", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fakeFetch = vi
    .fn()
    .mockResolvedValueOnce(respond({}, 403, { "x-ratelimit-remaining": "0" }))
    .mockResolvedValueOnce(respond(repoOk, 200));
  vi.stubGlobal("fetch", fakeFetch);

  const pending = createGitHubClient("token-falso").getRepository("octocat", "hello-world");
  await vi.advanceTimersByTimeAsync(1000);

  await expect(pending).resolves.toMatchObject({ full_name: "octocat/hello-world" });
  expect(fakeFetch).toHaveBeenCalledTimes(2);
});
