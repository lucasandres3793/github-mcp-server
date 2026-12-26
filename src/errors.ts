import type { z } from "zod";

export type ErrorCode =
  | "VALIDATION_ERROR" // el input no cumple el schema: GitHub no se enteró
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "REPO_ALREADY_EXISTS"
  | "ISSUES_DISABLED"
  | "RATE_LIMITED"
  | "GITHUB_REJECTED"
  | "GITHUB_UNAVAILABLE";

export type Failure = { ok: false; error: { code: ErrorCode; message: string } };
export type Success = { ok: true; data: unknown };
export type ToolResult = Success | Failure;

export const success = (data: unknown): Success => ({ ok: true, data });

export const failure = (code: ErrorCode, message: string): Failure => ({
  ok: false,
  error: { code, message },
});

// ---------- Error local: el input está mal ----------

export function validationFailure(error: z.ZodError): Failure {
  const problems = error.issues.map((issue) => {
    const field = issue.path.join(".");
    return field ? `${field}: ${issue.message}` : issue.message;
  });
  return failure("VALIDATION_ERROR", problems.join("; "));
}

// ---------- Error upstream: GitHub respondió mal o no respondió ----------

type GitHubError = {
  status?: number;
  response?: {
    headers?: Record<string, string | undefined>;
    data?: { message?: string; errors?: { field?: string; message?: string }[] };
  };
};

export const statusOf = (error: unknown) => (error as GitHubError).status;

export function upstreamFailure(error: unknown): Failure {
  const { status, response } = error as GitHubError;
  const headers = response?.headers ?? {};

  const rateLimited =
    status === 429 ||
    (status === 403 &&
      (headers["x-ratelimit-remaining"] === "0" || headers["retry-after"] !== undefined));

  if (rateLimited) {
    return failure("RATE_LIMITED", "Se alcanzó el límite de requests de GitHub. Esperar antes de reintentar.");
  }

  switch (status) {
    case 401:
      return failure("UNAUTHORIZED", "Token inválido o expirado. Hay que actualizar GITHUB_TOKEN; reintentar no lo resuelve.");
    case 403:
      return failure("FORBIDDEN", "El token no tiene permisos para esta operación, o el repositorio está archivado.");
    case 404:
      return failure("NOT_FOUND", "Repositorio no encontrado o sin permisos de acceso");
    case 410:
      return failure("ISSUES_DISABLED", "El repositorio tiene los issues deshabilitados.");
    case 422: {
      const reasons = (response?.data?.errors ?? []).map((e) => e.message).filter(Boolean);
      const reason = reasons.join("; ") || response?.data?.message || "datos inválidos";
      return failure("GITHUB_REJECTED", `GitHub rechazó los datos: ${reason}`);
    }
    default:
      return failure(
        "GITHUB_UNAVAILABLE",
        "GitHub no respondió correctamente. Si era una creación, verificar si se hizo antes de reintentar.",
      );
  }
}
