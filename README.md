# GitHub MCP Server

Servidor MCP que le permite a un agente de IA operar GitHub en lenguaje natural: crear repositorios, issues y archivos, y listar lo que hay en la cuenta. El modelo elige qué tool usar; el servidor valida los datos, ejecuta la operación y devuelve un resultado o un error claro.

Resuelve las tareas chicas de GitHub que obligan a salir del editor. Módulo 5 (Back), Henry.

## Arquitectura

```mermaid
flowchart LR
  U["Usuario"] --> A["Antigravity<br/>agente de IA"]
  A <-->|stdio| M["MCP Server<br/>valida y ejecuta"]
  M <-->|HTTPS| G["GitHub API"]
```

| Archivo | Responsabilidad |
| --- | --- |
| `src/index.ts` | Inicia el servidor y recibe las llamadas |
| `src/tools.ts` | Qué hace cada tool |
| `src/schemas.ts` | Qué parámetros acepta, con Zod |
| `src/github.ts` | Único archivo que usa Octokit |
| `src/errors.ts` | Clases de error y su traducción |
| `src/retry.ts` | Reintentos con espera creciente |

## Requisitos

- Node.js 22.12 o superior
- Un token de GitHub con permiso `repo`
- Antigravity, u otra aplicación compatible con MCP

## Instalación

```bash
git clone https://github.com/lucasandres3793/github-mcp-server.git
cd github-mcp-server
npm install
npm run build
```

## Configuración

### 1. Obtener el token

1. Entrar a [github.com/settings/tokens](https://github.com/settings/tokens) y elegir **Generate new token (classic)**.
2. Ponerle un nombre y una fecha de vencimiento.
3. Marcar el permiso `repo`.
4. Generarlo y copiarlo. GitHub lo muestra una sola vez.

### 2. Configurar `.env`

```bash
cp .env.example .env
```

Completar `GITHUB_TOKEN` en `.env`. El archivo está en `.gitignore` y no se sube.

### 3. Registrar el servidor en Antigravity

Abrir la configuración de MCP (**MCP Servers → Manage MCP Servers → View raw config**) y agregar:

```json
{
  "mcpServers": {
    "github-mcp-server": {
      "command": "node",
      "args": ["/ruta/completa/a/github-mcp-server/dist/index.js"],
      "env": { "GITHUB_TOKEN": "el-token" }
    }
  }
}
```

En la versión probada, el archivo está en `~/.gemini/config/mcp_config.json`. Si Antigravity no encuentra `node`, usar la ruta que devuelve `which node`. Después de guardar, reiniciar la aplicación.

Las pruebas hechas con Antigravity están en [INTEGRACION.md](INTEGRACION.md).

## Tools

Los parámetros con `?` son opcionales.

| Tool | Función | Parámetros |
| --- | --- | --- |
| `create_repository` | Crea un repositorio en la cuenta | `name`: string. `description?`: string. `private?`: boolean, por defecto `false` |
| `list_repositories` | Lista los repositorios de la cuenta | `type?`: `all`, `public` o `private`. `sort?`: `created`, `updated`, `pushed` o `full_name`. `per_page?`: number, de 1 a 100 |
| `create_issue` | Abre un issue | `owner`, `repo`, `title`: string. `body?`: string |
| `create_file` | Agrega un archivo de texto con un commit. No modifica archivos existentes | `owner`, `repo`, `path`, `content`, `message`: string. `branch?`: string |

## Ejemplos de uso

1. "Listá mis repositorios públicos"
2. "Creá un repositorio privado llamado mi-proyecto"
3. "Creá un issue en mi-proyecto con el título 'Falta la documentación'"
4. "Creá un archivo llamado notas.md en mi-proyecto que diga 'Primera versión'"
5. "Mostrame mis repositorios privados, ordenados por nombre"

No hace falta indicar el dueño del repositorio: si falta, el agente lo busca con `list_repositories`.

## Errores

| Clase | Cuándo ocurre |
| --- | --- |
| `ValidationError` | Los datos están mal. GitHub no recibe ninguna llamada |
| `AuthenticationError` | `GITHUB_TOKEN` falta, es inválido o venció |
| `GitHubAPIError` | GitHub no puede completar la operación |

El agente recibe un código y un mensaje, nunca el error crudo. Ante un 404 de un repositorio:

> The repository mi-proyecto was not found. Please check the name and try again.

**Reintentos.** Solo ante un 403 por límite de pedidos, con esperas de 1, 2 y 4 segundos. Un 403 también puede ser falta de permisos: ese caso no se reintenta, porque esperar no lo resuelve. Tampoco se reintentan los errores 400 y 401.

## Pruebas

```bash
npm test
```

Corre los tests con un GitHub simulado. El detalle está en [TESTING.md](TESTING.md).

```bash
npm run probar
```

Prueba las tools contra GitHub real. **Escribe en la cuenta:** crea un repositorio privado, un issue y dos archivos. Para usarlo con otra cuenta, cambiar `owner` en `scripts/probar.mjs`.
