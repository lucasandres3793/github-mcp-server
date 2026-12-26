import { Octokit } from "@octokit/rest";
import { GitHubAPIError, statusOf, toToolError } from "./errors.js";
import { withRetry } from "./retry.js";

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

export type FileDTO = {
  path: string;
  branch: string;
  commit_sha: string;
  html_url: string;
};

type NewFile = {
  owner: string;
  repo: string;
  branch: string;
  path: string;
  content: string;
  message: string;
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

// ---------- Cliente: el único lugar que conoce Octokit ----------

export function createGitHubClient(token: string) {
  const octokit = new Octokit({
    auth: token,
    request: {
      // Si GitHub no contesta en 15 segundos, corta en vez de quedar colgado
      fetch: (url: string, options: RequestInit) =>
        fetch(url, { ...options, signal: AbortSignal.timeout(15_000) }),
    },
  });

  // Todas las llamadas pasan por acá, así que el retry se define una sola vez
  octokit.hook.wrap("request", (request, options) =>
    withRetry(async () => request(options)),
  );

  return {
    async getAuthenticatedLogin(): Promise<string> {
      const { data } = await octokit.rest.users.getAuthenticated();
      return data.login;
    },

    async getRepository(owner: string, repo: string) {
      const { data } = await octokit.rest.repos.get({ owner, repo });
      return {
        ...toRepoDTO(data),
        has_issues: data.has_issues,
        archived: data.archived,
        default_branch: data.default_branch,
      };
    },

    async createRepository(input: {
      name: string;
      description?: string;
      private: boolean;
    }): Promise<RepoDTO> {
      const { data } = await octokit.rest.repos.createForAuthenticatedUser(input);
      return toRepoDTO(data);
    },

    async listRepositories(input: {
      type: "all" | "public" | "private";
      sort: "created" | "updated" | "pushed" | "full_name";
      per_page: number;
    }): Promise<RepoDTO[]> {
      const { data } = await octokit.rest.repos.listForAuthenticatedUser(input);
      return data.map(toRepoDTO);
    },

    async createIssue(input: {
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
    },

    // Paso 1: a qué commit apunta la rama. Devuelve null si el repo está vacío
    async getBranchHead(owner: string, repo: string, branch: string): Promise<string | null> {
      try {
        const { data } = await octokit.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
        return data.object.sha;
      } catch (error) {
        if (statusOf(error) === 409) return null;
        if (statusOf(error) === 404) {
          throw new GitHubAPIError("NOT_FOUND", `La rama "${branch}" no existe en ${repo}.`);
        }
        throw error;
      }
    },

    // Recorre la ruta carpeta por carpeta: "docs/guia.md" también choca si "docs" es un archivo
    async isPathTaken(owner: string, repo: string, path: string, ref: string): Promise<boolean> {
      const parts = path.split("/");
      for (let i = 1; i <= parts.length; i++) {
        try {
          const { data } = await octokit.rest.repos.getContent({
            owner,
            repo,
            ref,
            path: parts.slice(0, i).join("/"),
          });
          if (i === parts.length || !Array.isArray(data)) return true;
        } catch (error) {
          if (statusOf(error) === 404) return false;
          throw error;
        }
      }
      return false;
    },

    // Pasos 2 a 6: cada uno usa el SHA que devolvió otro anterior
    async createCommitWithFile(file: NewFile & { base_commit_sha: string }): Promise<FileDTO> {
      const { owner, repo, branch, path, content, message, base_commit_sha } = file;

      // 2. Tree del commit actual
      const base = await octokit.rest.git.getCommit({ owner, repo, commit_sha: base_commit_sha });

      // 3. Blob con el contenido
      const blob = await octokit.rest.git.createBlob({ owner, repo, content, encoding: "utf-8" });

      // 4. Tree nuevo. Sin base_tree, el commit borraría el resto del proyecto
      const tree = await octokit.rest.git.createTree({
        owner,
        repo,
        base_tree: base.data.tree.sha,
        tree: [{ path, mode: "100644", type: "blob", sha: blob.data.sha }],
      });

      // 5. Commit. Sin parents, nacería sin historia
      const commit = await octokit.rest.git.createCommit({
        owner,
        repo,
        message,
        tree: tree.data.sha,
        parents: [base_commit_sha],
      });

      // 6. Mover la rama. Con force: false, GitHub rechaza si alguien la actualizó en el medio
      try {
        await octokit.rest.git.updateRef({
          owner,
          repo,
          ref: `heads/${branch}`,
          sha: commit.data.sha,
          force: false,
        });
      } catch (error) {
        const translated = toToolError(error, repo);
        if (statusOf(error) === 422 && /fast.?forward/i.test(translated.message)) {
          throw new GitHubAPIError(
            "BRANCH_CONFLICT",
            `La rama "${branch}" cambió durante el proceso y no se modificó nada. Volver a intentar.`,
          );
        }
        throw error;
      }

      return { path, branch, commit_sha: commit.data.sha, html_url: commit.data.html_url };
    },

    // Un repo vacío no tiene commit del que partir: el primer archivo va por el endpoint contents
    async createFirstFile(file: NewFile): Promise<FileDTO> {
      const { owner, repo, branch, path, content, message } = file;
      const { data } = await octokit.rest.repos.createOrUpdateFileContents({
        owner,
        repo,
        path,
        message,
        content: Buffer.from(content, "utf-8").toString("base64"),
      });
      return {
        path,
        branch,
        commit_sha: data.commit.sha ?? "",
        html_url: data.commit.html_url ?? "",
      };
    },
  };
}

export type GitHubClient = ReturnType<typeof createGitHubClient>;
