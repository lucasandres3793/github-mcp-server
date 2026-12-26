import { vi } from "vitest";
import type { GitHubClient } from "../src/github.js";
import { createTools } from "../src/tools.js";

// Imita solo lo que el código lee de un error de Octokit: status, headers y mensaje
export const githubError = (
  status: number,
  headers: Record<string, string> = {},
  message = "",
) => Object.assign(new Error(message), { status, response: { headers, data: { message } } });

export const repoOk = {
  full_name: "octocat/hello-world",
  html_url: "https://github.com/octocat/hello-world",
  private: false,
  description: null,
  owner: { login: "octocat" },
  has_issues: true,
  archived: false,
  default_branch: "main",
};

export const issueOk = {
  number: 7,
  title: "Bug en el login",
  state: "open",
  html_url: "https://github.com/octocat/hello-world/issues/7",
};

// GitHub falso con las dos operaciones que usa create_issue, y nada más
export function setup() {
  const github = {
    getRepository: vi.fn<GitHubClient["getRepository"]>().mockResolvedValue(repoOk),
    createIssue: vi.fn<GitHubClient["createIssue"]>().mockResolvedValue(issueOk),
  };
  const tools = createTools(github as unknown as GitHubClient);
  const tool = tools.find((t) => t.definition.name === "create_issue");
  if (!tool) throw new Error("create_issue no está en el catálogo");
  return { github, createIssue: tool.handler };
}
