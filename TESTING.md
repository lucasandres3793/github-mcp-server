# Testing del servidor MCP

Tool elegida: `create_issue`. Homework de la clase 8, Módulo 5 (Back), Henry.

    npm test

Los tests están en `tests/`, con el nombre `<tema>.test.ts`. No usan la red, tokens reales ni el reloj.

| Archivo | Qué prueba |
| --- | --- |
| `create-issue.contract.test.ts` | El schema de Zod: 3 inputs válidos y 7 inválidos |
| `errors.test.ts` | La traducción de errores de GitHub, que es una función pura |
| `create-issue.handler.test.ts` | El handler con un GitHub falso: caso feliz, 401, rate limit, input inválido y repo no disponible |
| `retry.test.ts` | Las esperas de 1, 2 y 4 segundos, y los errores que no se reintentan |
| `github.test.ts` | Que el cliente real tenga conectado el retry |

El handler recibe el cliente de GitHub desde afuera (`createTools(github)`). Por eso el mock tiene solo dos funciones, `getRepository` y `createIssue`, y no imita Octokit.

## Verificación con MCP Inspector

Ejecutada el 26/12/2026 contra GitHub real, con el modo de línea de comandos del Inspector.

**1. Tools disponibles**

    npx -y @modelcontextprotocol/inspector --cli node dist/index.js --method tools/list

Resultado: `create_repository`, `list_repositories`, `create_issue` y `create_file`.

**2. Input válido**

    npx -y @modelcontextprotocol/inspector --cli node dist/index.js --method tools/call --tool-name create_issue --tool-arg owner=lucasandres3793 --tool-arg repo=prueba-mcp --tool-arg "title=Prueba desde Inspector"

```
[mcp] Request recibida: create_issue {"owner":"lucasandres3793","repo":"prueba-mcp","title":"Prueba desde Inspector"}
[mcp] 2026-12-26T13:05:58.858Z create_issue -> ok
{ "ok": true, "data": { "number": 2, "title": "Prueba desde Inspector", "state": "open", "html_url": "https://github.com/lucasandres3793/prueba-mcp/issues/2" } }
isError: false
```

**3. Input inválido:** el mismo comando, con `title=ab`.

```
[mcp] Request recibida: create_issue {"owner":"lucasandres3793","repo":"prueba-mcp","title":"ab"}
[mcp] 2026-12-26T13:05:59.402Z create_issue -> VALIDATION_ERROR
{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "title: title necesita al menos 3 caracteres" } }
isError: true
```

`prueba-mcp` es un repositorio privado, así que el link del issue no abre desde otra cuenta.

## Code review con IA

La revisión la hizo Claude, con las preguntas de la consigna. Además de leer los tests, se introdujeron errores a propósito en el código para comprobar si los detectaban.

| Observación | Evaluación | Qué se hizo |
| --- | --- | --- |
| Si el retry también se activaba ante un 429, ningún test fallaba | Problema real: la consigna pide reintentar solo el 403 | Se agregó el caso |
| Se podía borrar la conexión entre el cliente y el retry sin que ningún test fallara | Problema real: cada pieza estaba probada, pero no la unión | Se agregó `github.test.ts` |
| Un test compara el mensaje exacto del 404 | Aceptado: la consigna de la clase 9 fija esa frase, así que es parte del contrato | Queda igual, con un comentario |
| El mock se convierte al tipo del cliente completo, y TypeScript no avisa si le falta una función | Mejora opcional: si el handler usa una función nueva, el test falla al ejecutarse | Queda igual |
| `create_file` solo está probada contra GitHub real, con `npm run probar` | Mejora pendiente: la consigna pide cubrir una tool | Queda anotada |

## Reflexión

**¿Por qué los tests no deberían hablar con la API real de GitHub, incluso con tokens disponibles?**
Porque el resultado dejaría de depender solo del código. Un test podría fallar por la red, un token vencido o el límite de requests, y cada corrida crearía issues de verdad. Además, hay fallas que no se pueden pedir a voluntad, como un rate limit. La API real se prueba aparte y a mano.

**¿Qué problema concreto evita el assert de "no llamado" con un input inválido?**
Que la tool devuelva el error correcto después de haber actuado igual. Mirar solo la respuesta no alcanza: el agente leería "input inválido", lo corregiría y reintentaría, y quedarían dos issues.

**¿Por qué conviene afirmar sobre `issue.code` y `path` y no sobre el mensaje de Zod?**
Porque el código y el campo indican qué regla falló y dónde, y son estables. El mensaje es texto para leer: puede cambiar por una mejora de redacción, por el idioma o por una versión nueva de Zod, sin que cambie el comportamiento.

**¿Qué otro escenario de error agregarías y cómo lo modelarías?**
Una conexión que se corta justo al crear el issue. En el mock, `getRepository` responde bien y `createIssue` rechaza con `status: 500`, que es lo que devuelve Octokit cuando no hay respuesta. El test comprobaría que la tool devuelve `GITHUB_UNAVAILABLE` y que `createIssue` se llamó una sola vez. Es el caso más delicado, porque el issue pudo haberse creado y reintentar a ciegas lo duplicaría.
