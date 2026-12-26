import { z } from "zod";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { CreateIssueInput, CreateRepositoryInput, ListRepositoriesInput } from "./schemas.js";
import {
  createIssue,
  createRepository,
  getAuthenticatedLogin,
  getRepository,
  listRepositories,
} from "./github.js";
import {
  failure,
  statusOf,
  success,
  upstreamFailure,
  validationFailure,
  type ToolResult,
} from "./errors.js";

const repoExists = (name: string) =>
  failure(
    "REPO_ALREADY_EXISTS",
    `Ya existe un repositorio "${name}" en la cuenta. Elegir otro nombre, o usar el existente.`,
  );

// ---------- create_repository ----------

async function handleCreateRepository(args: unknown): Promise<ToolResult> {
  // 1. Validación
  const parsed = CreateRepositoryInput.safeParse(args);
  if (!parsed.success) return validationFailure(parsed.error);
  const input = parsed.data;

  // 2. Preflight: ¿el nombre está libre?
  try {
    const owner = await getAuthenticatedLogin();
    const existing = await getRepository(owner, input.name);
    // Si el repo fue renombrado, GitHub redirige y devuelve otro nombre: ese no cuenta
    const sameName =
      existing.full_name.toLowerCase() === `${owner}/${input.name}`.toLowerCase();
    if (sameName) return repoExists(input.name);
  } catch (error) {
    // Acá un 404 es la buena noticia: el nombre está libre
    if (statusOf(error) !== 404) return upstreamFailure(error);
  }

  // 3. Llamada, 4. DTO y 5. respuesta
  try {
    return success(await createRepository(input));
  } catch (error) {
    const result = upstreamFailure(error);
    // Pudo crearse entre el preflight y la llamada
    if (/already exists/i.test(result.error.message)) return repoExists(input.name);
    return result;
  }
}

// ---------- list_repositories ----------

async function handleListRepositories(args: unknown): Promise<ToolResult> {
  const parsed = ListRepositoriesInput.safeParse(args);
  if (!parsed.success) return validationFailure(parsed.error);

  // Sin preflight: es una sola lectura y no modifica nada
  try {
    return success(await listRepositories(parsed.data));
  } catch (error) {
    return upstreamFailure(error);
  }
}

// ---------- create_issue ----------

async function handleCreateIssue(args: unknown): Promise<ToolResult> {
  // 1. Validación
  const parsed = CreateIssueInput.safeParse(args);
  if (!parsed.success) return validationFailure(parsed.error);
  const input = parsed.data;

  try {
    // 2. Preflight: ¿el repo existe y acepta issues? Un 404 corta acá
    const repo = await getRepository(input.owner, input.repo);
    if (repo.archived) {
      return failure("FORBIDDEN", "El repositorio está archivado y no acepta issues nuevos.");
    }
    if (!repo.has_issues) {
      return failure("ISSUES_DISABLED", "El repositorio tiene los issues deshabilitados.");
    }

    // 3. Llamada, 4. DTO y 5. respuesta
    return success(await createIssue(input));
  } catch (error) {
    return upstreamFailure(error);
  }
}

// ---------- Catálogo ----------

const toInputSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: "input" }) as Tool["inputSchema"];

type ToolEntry = { definition: Tool; handler: (args: unknown) => Promise<ToolResult> };

export const tools: ToolEntry[] = [
  {
    definition: {
      name: "create_repository",
      description:
        "Crea un repositorio en la cuenta de GitHub del token. Por defecto es PÚBLICO: si el usuario no aclaró la visibilidad, preguntarle antes.",
      inputSchema: toInputSchema(CreateRepositoryInput),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    handler: handleCreateRepository,
  },
  {
    definition: {
      name: "list_repositories",
      description:
        "Lista los repositorios a los que accede la cuenta del token. Usarla primero para conocer el owner y el nombre exactos antes de operar sobre un repositorio.",
      inputSchema: toInputSchema(ListRepositoriesInput),
      annotations: { readOnlyHint: true },
    },
    handler: handleListRepositories,
  },
  {
    definition: {
      name: "create_issue",
      description:
        "Crea un issue en un repositorio existente. No inventar owner ni repo: si no se conocen, obtenerlos con list_repositories. Cada llamada exitosa crea un issue nuevo.",
      inputSchema: toInputSchema(CreateIssueInput),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    handler: handleCreateIssue,
  },
];
