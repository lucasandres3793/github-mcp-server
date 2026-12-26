import { Octokit } from "@octokit/rest";
import dotenv from "dotenv";

// Busca .env en la raíz del proyecto, sin importar desde dónde se lance el server.
// quiet es obligatorio: sin eso, dotenv escribe en stdout y rompe el protocolo.
dotenv.config({ path: new URL("../.env", import.meta.url), quiet: true });

const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.error("[mcp] Error: GITHUB_TOKEN no está configurado en .env");
  process.exit(1);
}

const octokit = new Octokit({
  auth: token,
  request: {
    // Si GitHub no contesta en 15 segundos, corta en vez de quedar colgado
    fetch: (url: string, options: RequestInit) =>
      fetch(url, { ...options, signal: AbortSignal.timeout(15_000) }),
  },
});

// ---------- DTOs: solo lo que el agente necesita ----------

export type RepoDTO = {
  full_name: string;
  html_url: string;
  private: boolean;
  description: string | null;
  owner: { login: string };
};

export type IssueDTO = {
  number: number;
  title: string;
  state: string;
  html_url: string;
};

function toRepoDTO(repo: RepoDTO): RepoDTO {
  return {
    full_name: repo.full_name,
    html_url: repo.html_url,
    private: repo.private,
    description: repo.description,
    owner: { login: repo.owner.login },
  };
}

// ---------- Operaciones ----------

export async function getAuthenticatedLogin(): Promise<string> {
  const { data } = await octokit.rest.users.getAuthenticated();
  return data.login;
}

export async function getRepository(owner: string, repo: string) {
  const { data } = await octokit.rest.repos.get({ owner, repo });
  return { ...toRepoDTO(data), has_issues: data.has_issues, archived: data.archived };
}

export async function createRepository(input: {
  name: string;
  description?: string;
  private: boolean;
}): Promise<RepoDTO> {
  const { data } = await octokit.rest.repos.createForAuthenticatedUser(input);
  return toRepoDTO(data);
}

export async function listRepositories(input: {
  type: "all" | "public" | "private";
  sort: "created" | "updated" | "pushed" | "full_name";
  per_page: number;
}): Promise<RepoDTO[]> {
  const { data } = await octokit.rest.repos.listForAuthenticatedUser(input);
  return data.map(toRepoDTO);
}

export async function createIssue(input: {
  owner: string;
  repo: string;
  title: string;
  body?: string;
}): Promise<IssueDTO> {
  const { data } = await octokit.rest.issues.create(input);
  return {
    number: data.number,
    title: data.title,
    state: data.state,
    html_url: data.html_url,
  };
}
