import { describe, expect, it } from "vitest";
import { CreateIssueInput } from "../src/schemas.js";

const valid = { owner: "octocat", repo: "hello-world", title: "Bug en el login" };

describe("contrato de create_issue: inputs válidos", () => {
  it("acepta los campos obligatorios", () => {
    const result = CreateIssueInput.safeParse(valid);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(valid);
  });

  it("acepta un body opcional", () => {
    const input = { ...valid, body: "Pasos para reproducirlo" };
    const result = CreateIssueInput.safeParse(input);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(input);
  });

  it("recorta los espacios del título y acepta el mínimo de 3 caracteres", () => {
    const result = CreateIssueInput.safeParse({ ...valid, title: "  Bug  " });
    expect(result.success).toBe(true);
    expect(result.data?.title).toBe("Bug");
  });
});

describe("contrato de create_issue: inputs inválidos", () => {
  it.each([
    ["falta repo", { owner: "octocat", title: "Bug en el login" }, "invalid_type", ["repo"]],
    ["owner no es texto", { ...valid, owner: 123 }, "invalid_type", ["owner"]],
    ["owner trae el repo pegado", { ...valid, owner: "octocat/hello-world" }, "invalid_format", ["owner"]],
    ["repo tiene espacios", { ...valid, repo: "hello world" }, "invalid_format", ["repo"]],
    ["título demasiado corto", { ...valid, title: "ab" }, "too_small", ["title"]],
    ["título solo con espacios", { ...valid, title: "     " }, "too_small", ["title"]],
    ["campo que no existe", { ...valid, prioridad: "alta" }, "unrecognized_keys", []],
  ])("rechaza: %s", (_caso, input, code, path) => {
    const result = CreateIssueInput.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([expect.objectContaining({ code, path })]);
  });
});
