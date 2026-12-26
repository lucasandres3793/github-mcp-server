import type { z } from "zod";

// ---------- Forma de las respuestas ----------

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "REPO_ALREADY_EXISTS"
  | "FILE_ALREADY_EXISTS"
  | "BRANCH_CONFLICT"
  | "ISSUES_DISABLED"
  | "RATE_LIMITED"
  | "GITHUB_REJECTED"
  | "GITHUB_UNAVAILABLE"
  | "INTERNAL_ERROR";

export type Failure = { ok: false; error: { code: ErrorCode; message: string } };
export type Success = { ok: true; data: unknown };
export type ToolResult = Success | Failure;

// ---------- Clases de error ----------

// Base común: todo error que llega al agente tiene un código y un mensaje claro
export class ToolError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

// El input está mal: GitHub no se enteró
export class ValidationError extends ToolError {
  constructor(message: string) {
    super("VALIDATION_ERROR", message);
  }

  static fromZod(error: z.ZodError): ValidationError {
    const problems = error.issues.map((issue) => {
      const field = issue.path.join(".");
      return field ? `${field}: ${issue.message}` : issue.message;
    });
    return new ValidationError(problems.join("; "));
  }
}

// Falta GITHUB_TOKEN, es inválido o venció
export class AuthenticationError extends ToolError {
  constructor(message: string) {
    super("UNAUTHORIZED", message);
  }
}

// El input y el token están bien, pero la operación no se pudo hacer en GitHub
export class GitHubAPIError extends ToolError {}

// ---------- Traducción: de error crudo a instrucción clara ----------

type RawGitHubError = {
  status?: number;
  response?: {
    headers?: Record<string, string | undefined>;
    data?: { message?: string; errors?: { message?: string }[] };
  };
};

export const statusOf = (error: unknown) => (error as RawGitHubError | null)?.status;

const headersOf = (error: unknown) =>
  (error as RawGitHubError | null)?.response?.headers ?? {};

// Un 403 también puede ser falta de permisos: solo es límite si GitHub lo señala
export function isRateLimit(error: unknown): boolean {
  const status = statusOf(error);
  if (status === 429) return true;
  if (status !== 403) return false;

  const headers = headersOf(error);
  const message = (error as RawGitHubError).response?.data?.message ?? "";
  return (
    headers["x-ratelimit-remaining"] === "0" ||
    headers["retry-after"] !== undefined ||
    /rate limit/i.test(message)
  );
}

function rateLimitMessage(error: unknown): string {
  const headers = headersOf(error);
  const base = "Se alcanzó el límite de requests de GitHub.";
  const seconds = Number(headers["retry-after"]);
  if (seconds > 0) return `${base} Volver a intentar en ${seconds} segundos.`;

  const reset = Number(headers["x-ratelimit-reset"]);
  if (reset > 0) {
    return `${base} Volver a intentar después de ${new Date(reset * 1000).toISOString()}.`;
  }
  return `${base} Esperar unos minutos antes de volver a intentar.`;
}

export function toToolError(error: unknown, repo?: string): ToolError {
  if (error instanceof ToolError) return error;

  if (isRateLimit(error)) return new GitHubAPIError("RATE_LIMITED", rateLimitMessage(error));

  const status = statusOf(error);
  switch (status) {
    case undefined:
      return new ToolError("INTERNAL_ERROR", "Error interno del servidor MCP. Reintentar no lo resuelve.");
    case 401:
      return new AuthenticationError(
        "Token inválido o vencido. Hay que actualizar GITHUB_TOKEN; reintentar no lo resuelve.",
      );
    case 403:
      return new GitHubAPIError(
        "FORBIDDEN",
        "El token no tiene permisos para esta operación, o el repositorio está archivado.",
      );
    case 404:
      return new GitHubAPIError(
        "NOT_FOUND",
        repo
          ? `The repository ${repo} was not found. Please check the name and try again.`
          : "GitHub no encontró el recurso, o el token no tiene acceso.",
      );
    case 410:
      return new GitHubAPIError("ISSUES_DISABLED", "El repositorio tiene los issues deshabilitados.");
    case 422: {
      const data = (error as RawGitHubError).response?.data;
      const reasons = (data?.errors ?? []).map((e) => e.message).filter(Boolean);
      const reason = reasons.join("; ") || data?.message || "datos inválidos";
      return new GitHubAPIError("GITHUB_REJECTED", `GitHub rechazó los datos: ${reason}`);
    }
    default:
      return new GitHubAPIError(
        "GITHUB_UNAVAILABLE",
        "GitHub no respondió correctamente. Si era una creación, verificar si se hizo antes de reintentar.",
      );
  }
}

export const toFailure = (error: ToolError): Failure => ({
  ok: false,
  error: { code: error.code, message: error.message },
});
