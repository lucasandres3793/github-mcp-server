// Prueba las tres tools contra GitHub real, de a una y en orden.
// Con el nombre de una tool prueba solo esa: npm run probar -- create_file
// Escribe: crea el repo privado "prueba-mcp" (si no existe) y un issue y dos archivos adentro.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const owner = "lucasandres3793";
const repo = "prueba-mcp";

const pruebas = [
  ["Listar repositorios", "list_repositories", { per_page: 3 }, ["OK"]],
  ["Nombre con espacio", "create_repository", { name: "mi proyecto" }, ["VALIDATION_ERROR"]],
  ["Crear repo privado", "create_repository", { name: repo, private: true }, ["OK", "REPO_ALREADY_EXISTS"]],
  ["Crear el mismo repo", "create_repository", { name: repo, private: true }, ["REPO_ALREADY_EXISTS"]],
  ["Crear un issue", "create_issue", { owner, repo, title: "Prueba desde MCP" }, ["OK"]],
  ["Issue en repo inexistente", "create_issue", { owner, repo: "no-existe-xyz-123", title: "Prueba" }, ["NOT_FOUND"]],
  ["Crear el primer archivo", "create_file", { owner, repo, path: "README.md", content: "# Prueba MCP\n", message: "docs: agrega README" }, ["OK", "FILE_ALREADY_EXISTS"]],
  ["Crear otro con los 6 pasos", "create_file", { owner, repo, path: "docs/nota.md", content: "Creado con acentos: ñandú\n", message: "docs: agrega nota" }, ["OK", "FILE_ALREADY_EXISTS"]],
  ["Crear el mismo archivo", "create_file", { owner, repo, path: "docs/nota.md", content: "otro", message: "docs: pisa la nota" }, ["FILE_ALREADY_EXISTS"]],
  ["Ruta no permitida", "create_file", { owner, repo, path: "../afuera.md", content: "x", message: "docs: prueba" }, ["VALIDATION_ERROR"]],
  ["Archivo en repo inexistente", "create_file", { owner, repo: "no-existe-xyz-123", path: "a.md", content: "x", message: "docs: prueba" }, ["NOT_FOUND"]],
].filter(([, tool]) => !process.argv[2] || tool === process.argv[2]);

const transport = new StdioClientTransport({
  command: "node",
  args: ["dist/index.js"],
  stderr: "pipe",
});
let logs = "";
transport.stderr.on("data", (chunk) => (logs += chunk));

const client = new Client({ name: "pruebas", version: "1.0.0" });
let bien = 0;

try {
  await client.connect(transport);

  for (const [i, [titulo, tool, args, esperado]] of pruebas.entries()) {
    const { content } = await client.callTool({ name: tool, arguments: args });
    const result = JSON.parse(content[0].text);
    const codigo = result.ok ? "OK" : result.error.code;
    const paso = esperado.includes(codigo);
    if (paso) bien++;

    const detalle = !result.ok
      ? result.error.message
      : Array.isArray(result.data)
        ? result.data.map((r) => r.full_name).join(", ")
        : result.data.html_url;
    console.log(`${paso ? "PASA " : "FALLA"} ${i + 1}. ${titulo} -> ${codigo}\n         ${detalle}`);
  }

  console.log(`\n${bien} de ${pruebas.length} pruebas pasaron`);
} catch (error) {
  console.error(`\nSe cortó: ${error.message}\n${logs}`);
} finally {
  await client.close();
}

process.exitCode = bien === pruebas.length ? 0 : 1;
