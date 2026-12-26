import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { tools } from "./tools.js";

// Los logs van a stderr: stdout es el canal del protocolo
function log(message: string): void {
  console.error(`[mcp] ${new Date().toISOString()} ${message}`);
}

const server = new Server(
  { name: "lucasandres3793-github", version: "0.1.0" },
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
