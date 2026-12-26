# GitHub MCP Server

Servidor MCP en TypeScript que le permite a un agente de IA operar GitHub con tools validadas. Módulo 5 (Back), Henry.

## Tools

| Tool | Tipo | Parámetros |
| --- | --- | --- |
| `create_repository` | Escritura | `name`, `description` (opcional), `private` (por defecto `false`) |
| `list_repositories` | Lectura | `type`, `sort`, `per_page` (todos con valor por defecto) |
| `create_issue` | Escritura | `owner`, `repo`, `title`, `body` (opcional) |

## Cómo funciona cada llamada

1. **Validación:** Zod revisa el input con `safeParse`. Si está mal, GitHub no recibe ninguna llamada.
2. **Preflight:** antes de escribir, se verifica que el repositorio exista (`create_issue`) o que el nombre esté libre (`create_repository`).
3. **Llamada:** `github.ts` es el único archivo que usa Octokit.
4. **DTO:** la respuesta se reduce a los campos que el agente necesita.
5. **Respuesta estándar:** `{ "ok": true, "data": ... }` o `{ "ok": false, "error": { "code", "message" } }`.

## Errores

- **Locales:** `VALIDATION_ERROR`. El input no cumple el esquema y el agente puede corregirlo.
- **Upstream:** `NOT_FOUND`, `UNAUTHORIZED`, `FORBIDDEN`, `RATE_LIMITED`, `REPO_ALREADY_EXISTS`, `ISSUES_DISABLED`, `GITHUB_REJECTED` y `GITHUB_UNAVAILABLE`. El pedido era válido, pero no se pudo completar en GitHub.

## Cómo correrlo

Requiere Node.js 20 o superior y un token de GitHub con permiso `repo`.

    npm install
    cp .env.example .env

Completar `GITHUB_TOKEN` en `.env` y compilar:

    npm run build

Para abrirlo en MCP Inspector:

    npx @modelcontextprotocol/inspector node dist/index.js

## Pruebas contra GitHub real

`npm run probar` ejecuta las tres tools en orden. Crea un repositorio privado y un issue, así que escribe en la cuenta. Para usarlo con otra cuenta, cambiar `owner` en `scripts/probar.mjs`.

| Prueba | Resultado |
| --- | --- |
| Listar repositorios | `OK` |
| Crear un repo con un espacio en el nombre | `VALIDATION_ERROR` |
| Crear un repo privado | `OK` |
| Crear el mismo repo otra vez | `REPO_ALREADY_EXISTS` |
| Crear un issue | `OK` |
| Crear un issue en un repo que no existe | `NOT_FOUND` |
