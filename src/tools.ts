import { z } from "zod";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import {
  CreateFileInput,
  CreateIssueInput,
  CreateRepositoryInput,
  ListRepositoriesInput,
} from "./schemas.js";
import type { GitHubClient } from "./github.js";
import {
  GitHubAPIError,
  statusOf,
  toFailure,
  toToolError,
  ValidationError,
  type ToolResult,
} from "./errors.js";

function parse<S extends z.ZodType>(schema: S, args: unknown): z.output<S> {
  const parsed = schema.safeParse(args);
  if (!parsed.success) throw ValidationError.fromZod(parsed.error);
  return parsed.data;
}

const repoExists = (name: string) =>
  new GitHubAPIError(
    "REPO_ALREADY_EXISTS",
    `Ya existe un repositorio "${name}" en la cuenta. Elegir otro nombre, o usar el existente.`,
  );

// ---------- create_repository ----------

async function createRepository(github: GitHubClient, args: unknown) {
  const input = parse(CreateRepositoryInput, args);

  // Preflight: ¿el nombre está libre?
  const owner = await github.getAuthenticatedLogin();
  const existing = await github.getRepository(owner, input.name).catch((error) => {
    // Acá un 404 es la buena noticia: el nombre está libre
    if (statusOf(error) === 404) return null;
    throw error;
  });
  // Si el repo fue renombrado, GitHub redirige y devuelve otro nombre: ese no cuenta
  if (existing?.full_name.toLowerCase() === `${owner}/${input.name}`.toLowerCase()) {
    throw repoExists(input.name);
  }

  try {
    return await github.createRepository(input);
  } catch (error) {
    // Pudo crearse entre el preflight y la llamada
    if (/already exists/i.test(toToolError(error).message)) throw repoExists(input.name);
    throw error;
  }
}

// ---------- list_repositories ----------

// Sin preflight: es una sola lectura y no modifica nada
async function listRepositories(github: GitHubClient, args: unknown) {
  return github.listRepositories(parse(ListRepositoriesInput, args));
}

// ---------- create_issue ----------

async function createIssue(github: GitHubClient, args: unknown) {
  const input = parse(CreateIssueInput, args);

  // Preflight: ¿el repo existe y acepta issues? Un 404 corta acá
  const repo = await github.getRepository(input.owner, input.repo);
  if (repo.archived) {
    throw new GitHubAPIError("FORBIDDEN", "El repositorio está archivado y no acepta issues nuevos.");
  }
  if (!repo.has_issues) {
    throw new GitHubAPIError("ISSUES_DISABLED", "El repositorio tiene los issues deshabilitados.");
  }

  return github.createIssue(input);
}

// ---------- create_file ----------

async function createFile(github: GitHubClient, args: unknown) {
  const input = parse(CreateFileInput, args);
  const { owner, repo, path } = input;

  const repository = await github.getRepository(owner, repo);
  if (repository.archived) {
    throw new GitHubAPIError("FORBIDDEN", "El repositorio está archivado y no acepta cambios.");
  }

  const branch = input.branch ?? repository.default_branch;
  const base_commit_sha = await github.getBranchHead(owner, repo, branch);

  if (base_commit_sha === null) {
    if (branch !== repository.default_branch) {
      throw new GitHubAPIError("NOT_FOUND", `La rama "${branch}" no existe: el repositorio está vacío.`);
    }
    return github.createFirstFile({ ...input, branch });
  }

  // Se revisa sobre el mismo commit del que parte el cambio
  if (await github.isPathTaken(owner, repo, path, base_commit_sha)) {
    throw new GitHubAPIError(
      "FILE_ALREADY_EXISTS",
      `La ruta "${path}" ya está ocupada en ${repo}. No se modificó nada. Consultar al usuario antes de usar otra ruta.`,
    );
  }

  return github.createCommitWithFile({ ...input, branch, base_commit_sha });
}

// ---------- Catálogo ----------

type Handler = (github: GitHubClient, args: unknown) => Promise<unknown>;
type ToolEntry = { definition: Tool; handler: (args: unknown) => Promise<ToolResult> };

const toInputSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: "input" }) as Tool["inputSchema"];

const catalog: { definition: Tool; run: Handler }[] = [
  {
    definition: {
      name: "create_repository",
      description:
        "Crea un repositorio en la cuenta de GitHub del token. Por defecto es PÚBLICO: si el usuario no aclaró la visibilidad, preguntarle antes.",
      inputSchema: toInputSchema(CreateRepositoryInput),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    run: createRepository,
  },
  {
    definition: {
      name: "list_repositories",
      description:
        "Lista los repositorios a los que accede la cuenta del token. Usarla primero para conocer el owner y el nombre exactos antes de operar sobre un repositorio.",
      inputSchema: toInputSchema(ListRepositoriesInput),
      annotations: { readOnlyHint: true },
    },
    run: listRepositories,
  },
  {
    definition: {
      name: "create_issue",
      description:
        "Crea un issue en un repositorio existente. No inventar owner ni repo: si no se conocen, obtenerlos con list_repositories. Cada llamada exitosa crea un issue nuevo.",
      inputSchema: toInputSchema(CreateIssueInput),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    run: createIssue,
  },
  {
    definition: {
      name: "create_file",
      description:
        "Crea un archivo de texto nuevo en un repositorio de GitHub y lo guarda en un commit. Usar cuando el usuario pide agregar un archivo. Si el usuario no indicó el contenido, preguntárselo antes de llamar a esta tool: no inventarlo. No modifica archivos existentes: si la ruta ya está ocupada, devuelve FILE_ALREADY_EXISTS. Si no se conoce el repositorio exacto, llamar antes a list_repositories.",
      inputSchema: toInputSchema(CreateFileInput),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    run: createFile,
  },
];

// El cliente llega desde afuera: en producción es GitHub, en los tests uno falso
export function createTools(github: GitHubClient): ToolEntry[] {
  return catalog.map(({ definition, run }) => ({
    definition,
    handler: async (args) => {
      logRequest(definition.name, args);
      try {
        return { ok: true, data: await run(github, args) };
      } catch (error) {
        const repo = (args as { repo?: unknown } | null)?.repo;
        const toolError = toToolError(error, typeof repo === "string" ? repo : undefined);
        // Un error interno es un bug nuestro: el detalle va al log, no al agente
        if (toolError.code === "INTERNAL_ERROR") console.error("[mcp]", error);
        return toFailure(toolError);
      }
    },
  }));
}

// stderr, nunca stdout. Los textos largos se recortan para no volcar archivos enteros en el log
function logRequest(tool: string, args: unknown): void {
  const short = JSON.stringify(args, (_key, value) =>
    typeof value === "string" && value.length > 80 ? `${value.slice(0, 80)}... (${value.length} caracteres)` : value,
  );
  console.error(`[mcp] Request recibida: ${tool} ${short}`);
}
