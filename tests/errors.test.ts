import { describe, expect, it } from "vitest";
import {
  AuthenticationError,
  GitHubAPIError,
  isRateLimit,
  toToolError,
  ValidationError,
} from "../src/errors.js";
import { githubError } from "./helpers.js";

describe("isRateLimit", () => {
  it.each([
    ["403 sin requests disponibles", githubError(403, { "x-ratelimit-remaining": "0" }), true],
    ["403 con retry-after", githubError(403, { "retry-after": "60" }), true],
    ["403 con límite secundario en el mensaje", githubError(403, {}, "You have exceeded a secondary rate limit"), true],
    ["429", githubError(429), true],
    ["403 por permisos", githubError(403, { "x-ratelimit-remaining": "4999" }), false],
    ["401", githubError(401), false],
  ])("%s -> %s", (_caso, error, expected) => {
    expect(isRateLimit(error)).toBe(expected);
  });
});

describe("toToolError", () => {
  it.each([
    [401, "UNAUTHORIZED"],
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
    [410, "ISSUES_DISABLED"],
    [422, "GITHUB_REJECTED"],
    [500, "GITHUB_UNAVAILABLE"],
  ])("traduce %i a %s", (status, code) => {
    expect(toToolError(githubError(status)).code).toBe(code);
  });

  it("usa la clase que corresponde", () => {
    expect(toToolError(githubError(401))).toBeInstanceOf(AuthenticationError);
    expect(toToolError(githubError(404))).toBeInstanceOf(GitHubAPIError);
  });

  // La consigna de la clase 9 fija esta frase, así que acá el texto exacto es parte del contrato
  it("nombra el repositorio en el 404", () => {
    expect(toToolError(githubError(404), "hello-world").message).toBe(
      "The repository hello-world was not found. Please check the name and try again.",
    );
  });

  it("dice cuándo se renueva el límite", () => {
    const error = githubError(403, {
      "x-ratelimit-remaining": "0",
      "x-ratelimit-reset": "1767225600",
    });
    expect(toToolError(error).message).toContain("2026-01-01T00:00:00.000Z");
  });

  it("no vuelve a traducir un error propio", () => {
    const error = new ValidationError("falta el nombre del repo");
    expect(toToolError(error)).toBe(error);
  });
});
