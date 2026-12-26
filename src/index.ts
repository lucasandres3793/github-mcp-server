import dotenv from "dotenv";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { AuthenticationError } from "./errors.js";
import { createGitHubClient } from "./github.js";
import { createTools } from "./tools.js";

// Los logs van a stderr: stdout es el canal del protocolo
function log(message: string): void {
  console.error(`[mcp] ${new Date().toISOString()} ${message}`);
}

function readToken(): string {
  // Busca .env en la raíz del proyecto, sin importar desde dónde se lance el server.
  // quiet es obligatorio: sin eso, dotenv escribe en stdout y rompe el protocolo.
  dotenv.config({ path: new URL("../.env", import.meta.url), quiet: true });
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new AuthenticationError("GITHUB_TOKEN no está configurado.");
  return token;
}

try {
  const tools = createTools(createGitHubClient(readToken()));

  const server = new Server(
    { name: "lucasandres3793-github", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => tool.definition),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;

    const tool = tools.find((t) => t.definition.name === name);
    if (!tool) throw new McpError(ErrorCode.InvalidParams, `Tool desconocida: ${name}`);

    const result = await tool.handler(args);
    log(`${name} -> ${result.ok ? "ok" : result.error.code}`);

    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      isError: !result.ok,
    };
  });

  await server.connect(new StdioServerTransport());
  log("Servidor listo");
} catch (error) {
  log(`No se pudo iniciar: ${(error as Error).message}`);
  process.exit(1);
}
