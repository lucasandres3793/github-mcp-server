import { z } from "zod";

// Mensajes de Zod en español
z.config(z.locales.es());

const repoName = z
  .string("El nombre del repositorio es requerido y tiene que ser texto")
  .min(1, "El nombre del repositorio no puede estar vacío")
  .max(100, "El nombre del repositorio admite hasta 100 caracteres")
  .regex(
    /^[a-zA-Z0-9_.-]+$/,
    "El nombre del repositorio solo admite letras sin tilde, números, guion, guion bajo y punto, sin espacios",
  );

export const CreateRepositoryInput = z.strictObject({
  name: repoName.describe("Nombre del repositorio, sin espacios. Ejemplo: mi-proyecto"),
  description: z.string().optional().describe("Descripción corta del repositorio"),
  private: z
    .boolean()
    .default(false)
    .describe("true crea el repositorio privado; false lo crea público"),
});

export const ListRepositoriesInput = z.strictObject({
  type: z
    .enum(["all", "public", "private"])
    .default("all")
    .describe("Filtra por visibilidad"),
  sort: z
    .enum(["created", "updated", "pushed", "full_name"])
    .default("updated")
    .describe("Criterio de orden"),
  per_page: z
    .int("per_page tiene que ser un número entero")
    .min(1, "per_page mínimo es 1")
    .max(100, "per_page máximo es 100")
    .default(30)
    .describe("Cantidad de repositorios a devolver"),
});

export const CreateIssueInput = z.strictObject({
  owner: z
    .string("owner es requerido y tiene que ser texto")
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      "owner tiene que ser solo el usuario u organización, sin barras ni espacios",
    )
    .describe("Usuario u organización dueña del repositorio. Ejemplo: octocat"),
  repo: repoName.describe("Nombre del repositorio, sin el owner. Ejemplo: hello-world"),
  title: z
    .string("title es requerido y tiene que ser texto")
    .trim()
    .min(3, "title necesita al menos 3 caracteres")
    .describe("Título del issue"),
  body: z.string().optional().describe("Detalle del issue; admite Markdown"),
});
