import { beforeEach, describe, expect, it, vi } from "vitest";
import { githubError, issueOk, repoOk, setup } from "./helpers.js";

const input = { owner: "octocat", repo: "hello-world", title: "Bug en el login" };
const failsWith = (code: string) => ({ ok: false, error: { code, message: expect.any(String) } });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("handler de create_issue", () => {
  it("caso feliz: revisa el repo y crea el issue", async () => {
    const { github, createIssue } = setup();
    expect(await createIssue(input)).toEqual({ ok: true, data: issueOk });
    expect(github.getRepository).toHaveBeenCalledWith("octocat", "hello-world");
    expect(github.createIssue).toHaveBeenCalledExactlyOnceWith(input);
  });

  it("401: avisa que el problema es el token", async () => {
    const { github, createIssue } = setup();
    github.getRepository.mockRejectedValue(githubError(401));
    expect(await createIssue(input)).toEqual(failsWith("UNAUTHORIZED"));
    expect(github.createIssue).not.toHaveBeenCalled();
  });

  it("rate limit: devuelve RATE_LIMITED y no insiste", async () => {
    const { github, createIssue } = setup();
    github.createIssue.mockRejectedValue(
      githubError(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1767225600" }),
    );
    expect(await createIssue(input)).toEqual(failsWith("RATE_LIMITED"));
    expect(github.createIssue).toHaveBeenCalledTimes(1);
  });

  it("input inválido: GitHub no recibe ninguna llamada", async () => {
    const { github, createIssue } = setup();
    expect(await createIssue({ ...input, title: "ab" })).toEqual(failsWith("VALIDATION_ERROR"));
    expect(github.getRepository).not.toHaveBeenCalled();
    expect(github.createIssue).not.toHaveBeenCalled();
  });

  it("repo inexistente: el preflight corta antes de crear", async () => {
    const { github, createIssue } = setup();
    github.getRepository.mockRejectedValue(githubError(404));
    expect(await createIssue(input)).toEqual(failsWith("NOT_FOUND"));
    expect(github.createIssue).not.toHaveBeenCalled();
  });

  it.each([
    ["archivado", { archived: true }, "FORBIDDEN"],
    ["con los issues deshabilitados", { has_issues: false }, "ISSUES_DISABLED"],
  ])("repo %s: no intenta crear", async (_caso, change, code) => {
    const { github, createIssue } = setup();
    github.getRepository.mockResolvedValue({ ...repoOk, ...change });
    expect(await createIssue(input)).toEqual(failsWith(code));
    expect(github.createIssue).not.toHaveBeenCalled();
  });

  it("bug interno: no le muestra el detalle al agente", async () => {
    const { github, createIssue } = setup();
    github.createIssue.mockRejectedValue(new TypeError("detalle interno"));
    const result = await createIssue(input);
    expect(result).toEqual(failsWith("INTERNAL_ERROR"));
    expect(JSON.stringify(result)).not.toContain("detalle interno");
  });
});
