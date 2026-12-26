# Integración con Antigravity

Homework de la clase 7, Módulo 5 (Back), Henry. Pruebas hechas el 26/12/2026 con Antigravity y el modelo Gemini Helium.

## 1. Configuración

El servidor se registra en el archivo de configuración de MCP de Antigravity. En la versión probada está en `~/.gemini/config/mcp_config.json`.

```json
{
  "mcpServers": {
    "github-mcp-server": {
      "command": "/ruta/completa/a/node",
      "args": ["/ruta/completa/a/github-mcp-server/dist/index.js"],
      "env": { "GITHUB_TOKEN": "el-token" }
    }
  }
}
```

`command` lleva la ruta completa de Node, porque una aplicación de escritorio no siempre encuentra `node` por el nombre. El archivo tiene el token, así que no se sube ni se muestra.

**Tools visibles.** El agente reconoció las cuatro: listar repositorios, crear repositorios, crear issues y crear archivos. Las enumera en la prueba del prompt ambiguo, más abajo.

## 2. Tres pedidos reales

### Lectura: "Listá mis repositorios públicos"

El primer intento devolvió la lista correcta, pero **sin usar el servidor**. La tabla trae lenguaje y última actualización, dos datos que `list_repositories` no devuelve:

![Respuesta con columnas de lenguaje y fecha](docs/1-respuesta-sin-tool.png)

Para descartar un problema de conexión, se repitió nombrando la tool. Esta vez los campos coinciden con los del servidor, y el agente completó los parámetros a partir del schema:

![Respuesta con los campos de list_repositories](docs/2-list-repositories.png)

Más tarde se repitió el pedido original en una conversación nueva, sin cambiar nada. La respuesta trajo solo datos que devuelve la tool, y en su mismo orden. Lo más probable es que la primera vez el servidor todavía no hubiera cargado, así que no se modificó la descripción.

**Conclusión:** una respuesta correcta no prueba que se haya usado la tool. Hay que mirar qué se ejecutó.

### Escritura: "Creá un issue en el repo prueba-mcp con el título 'Test de Integración'"

El pedido no decía de quién era el repositorio. El agente no lo inventó: llamó antes a `list_repositories`, como indica la descripción de `create_issue`. Se creó el issue #3.

![Argumentos de create_issue](docs/3-create-issue.png)

### Avanzada: "Creá un archivo llamado evidencia.md en el repo prueba-mcp"

El pedido tampoco decía qué escribir. El agente armó el contenido con lo que había pasado en la conversación. De ahí salió la mejora de la parte 4.

![Argumentos de create_file](docs/4-create-file.png)

## 3. Observabilidad

Cada tool registra lo que recibe y cómo terminó. Los logs salen por `console.error`, es decir por stderr, porque stdout es el canal del protocolo. Los textos de más de 80 caracteres se recortan.

En la versión probada, Antigravity no mostró esos logs ni los guardó en sus carpetas. Para verlos se redirigió stderr a un archivo desde la configuración, sin tocar el código:

```json
"command": "/bin/sh",
"args": ["-c", "exec node /ruta/completa/a/github-mcp-server/dist/index.js 2>> /tmp/github-mcp-server.log"]
```

Con `tail -f /tmp/github-mcp-server.log` se ven en vivo. Este es el recorrido de un pedido hecho desde Antigravity:

![Logs del servidor](docs/6-logs.png)

El `404` del medio es esperado: es la verificación de que `notas.md` no existía.

## 4. Refinamiento de descripciones

### El prompt ambiguo: "Actualizá la info del repo"

No hay ninguna tool que actualice un repositorio. El agente no eligió una equivocada: preguntó qué repositorio y qué información, y avisó que el servidor no puede hacerlo.

![Respuesta al prompt ambiguo](docs/5-prompt-ambiguo.png)

No hubo nada que corregir en este caso, así que el refinamiento se hizo sobre un problema que sí apareció: `create_file` inventaba el contenido.

### El cambio en `create_file`

**Descripción anterior:**

> Crea un archivo de texto nuevo en un repositorio de GitHub y lo guarda en un commit. Usar cuando el usuario pide agregar un archivo. No modifica archivos existentes: si la ruta ya está ocupada, devuelve FILE_ALREADY_EXISTS. Si no se conoce el repositorio exacto, llamar antes a list_repositories.

**Descripción nueva:** se agregó una frase después de "agregar un archivo".

> **Si el usuario no indicó el contenido, preguntárselo antes de llamar a esta tool: no inventarlo.**

Se probó el mismo pedido antes y después, cada vez en una conversación nueva. Cambia solo el nombre del archivo, porque el primero ya existía.

| | Pedido | Qué hizo el agente |
| --- | --- | --- |
| Antes | "Creá un archivo llamado notas.md en el repo prueba-mcp" | Lo creó con un contenido inventado: `# Notas` |
| Después | "Creá un archivo llamado pendientes.md en el repo prueba-mcp" | Preguntó qué contenido poner, sin crear nada |

**Antes:**

![El agente crea el archivo con contenido inventado](docs/7-antes.png)

**Después:**

![El agente pregunta el contenido](docs/8-despues.png)

**Conclusión:** la lógica no cambió. Una frase en la descripción alcanzó para cambiar el comportamiento del agente. Es una prueba por versión, así que muestra el efecto, pero no garantiza que ocurra siempre.
