# Frontend GT7

Frontend del proyecto global (Grupo 7). Permite elegir un algoritmo clásico y un tamaño de entrada y muestra el tiempo de ejecución en los seis lenguajes soportados: C++, Java, TypeScript, PHP, JavaScript y Python.

Por defecto la aplicación usa mocks dentro del navegador. El cliente HTTP ya está preparado para consumir microservicios reales con URLs configurables, validación de contrato y fallos parciales.

## Requisitos

- Node.js 20 o superior (recomendado 24, ver `.nvmrc`).

## Puesta en marcha

```bash
npm install
npm start
```

Después abre <http://localhost:3000>.

`npm start` levanta un servidor estático con `scripts/serve.mjs`. No abras `index.html` directamente con el navegador: los módulos de JavaScript necesitan servirse por HTTP.

Si el puerto 3000 está ocupado: `PORT=3001 npm start`.

## Scripts

| Script                  | Descripción                                    |
| ----------------------- | ---------------------------------------------- |
| `npm start`             | Sirve el frontend en el puerto 3000            |
| `npm run format`        | Formatea con Prettier                          |
| `npm run format:check`  | Comprueba el formato con Prettier              |
| `npm run lint`          | Ejecuta ESLint                                 |
| `npm test`              | Tests de contrato + tests unitarios y de UI    |
| `npm run test:contract` | Tests de contrato de los mocks con `node:test` |
| `npm run test:unit`     | Tests unitarios y de UI con Vitest + jsdom     |
| `npm run build`         | Genera el build estático en `dist/`            |

## Uso

1. Elige un algoritmo: MergeSort, QuickSort, InsertionSort, SelectionSort, Fibonacci o Multiplicación de matrices.
2. Introduce un tamaño de entrada entero mayor que 0.
3. Pulsa **Ejecutar**.
4. La tabla muestra un resultado por lenguaje, ordenado de menor a mayor tiempo.

Con los mocks, cada resultado simula 5 mediciones y devuelve la mediana (`runs: 5`).

Si algunos servicios reales fallan, la tabla muestra los resultados válidos y el estado indica los lenguajes con error. Si fallan todos, se muestra un estado de error sin resultados.

## Configuración de microservicios

La configuración está en `config.js`, que se carga antes de la aplicación y se copia al build:

```js
globalThis.__BENCHMARK_CONFIG__ = {
  useMocks: true,
  timeoutMs: 5000,
  services: {
    cpp: '',
    java: '',
    typescript: '',
    php: '',
    javascript: '',
    python: '',
  },
};
```

- `useMocks: true` fuerza el modo mock. Es el valor por defecto.
- Para usar microservicios reales, pon `useMocks: false` y la URL base de cada servicio en `services`. Los lenguajes que dejen su URL vacía siguen usando el mock.
- `timeoutMs` define el tiempo máximo de espera por petición.
- Cada petición se envía a `POST {url}/api/v1/benchmark`.
- Las respuestas se validan contra el contrato: claves exactas, lenguaje y algoritmo solicitados, tamaño correcto, `timeMs` positivo y `runs: 5`.

`config.js` se copia a `dist/` en el build, por lo que se puede sustituir en despliegue sin recompilar. Pendiente de acordar con los otros grupos: contrato final, identificadores, puertos/URLs definitivos, CORS (los microservicios deben permitir el origen del frontend o publicarse detrás de un proxy inverso) y healthcheck. La UI todavía no consume endpoints de salud.

## Contrato previsto de la API

Cada microservicio expondrá:

```http
POST /api/v1/benchmark
Content-Type: application/json

{
  "algorithm": "mergesort",
  "size": 10000
}
```

Respuesta `200 OK`:

```json
{
  "language": "java",
  "algorithm": "mergesort",
  "size": 10000,
  "timeMs": 12.34,
  "runs": 5
}
```

Identificadores de lenguaje acordados: `cpp`, `java`, `typescript`, `php`, `javascript`, `python`.

## Tests

Hay dos suites:

- **Contrato** (`node:test`): comprueban que los mocks devuelven el JSON acordado para los 6 lenguajes y los 6 algoritmos: claves exactas, tipos, `language` en minúsculas, `size` entero, `timeMs` numérico positivo y `runs: 5`. También verifican que `mockRunBenchmark` devuelve los 6 resultados ordenados por tiempo.
- **Unitarios y de UI** (`Vitest` + `jsdom`): validación de tamaño y algoritmo, mediana y 5 ejecuciones, los 6 lenguajes, render de la tabla, orden, estados de carga/error/parcial, activación y desactivación del botón, arranque de la aplicación, lectura de configuración, cliente HTTP con POST a `/api/v1/benchmark`, validación de respuestas, timeout, fallos parciales, fallo total y fallback a mocks.

```bash
npm test                 # ejecuta contrato + unitarios/UI
npm run test:contract    # solo contrato
npm run test:unit        # solo unitarios/UI
```

Estos tests se ejecutan en el job `test` del workflow de CI.

## Build

`npm run build` genera un build estático en `dist/` con `index.html`, `style.css`, `config.js` y `src/` listo para servir sin bundler. `dist/` está ignorado por Git.

```bash
npm run build
```

## Estructura

```text
index.html                   Formulario y tabla
style.css                    Estilos
config.js                    Configuración runtime de URLs y modo mock
src/main.js                  Punto de entrada que inicializa la aplicación
src/app.js                   Lógica de la interfaz
src/config.js                Lectura y normalización de config.js
src/api/benchmarkClient.js   Cliente HTTP, fallos parciales y validación de respuestas
src/table.js                 Render de la tabla y etiquetas
src/ui/chart.js Gráfica de barras de tiempos por lenguaje
src/validation.js            Validación de tamaño y algoritmo
src/mocks/benchmarkMock.js   Mocks de los 6 microservicios
scripts/serve.mjs            Servidor estático para desarrollo
scripts/build.mjs            Genera el build estático en dist/
test/benchmarkMock.contract.test.js   Tests de contrato de los mocks
test/unit/                   Tests unitarios, de UI y del cliente HTTP
vitest.config.js             Configuración de Vitest
```

## Estado y siguientes pasos

- [x] UI funcional con mocks de los 6 lenguajes
- [x] Servidor local para desarrollo
- [x] Tests de contrato de los mocks
- [x] Tests unitarios y de UI con Vitest + jsdom
- [x] Build estático en `dist/`
- [x] Cliente HTTP configurable con fallos parciales y fallback a mocks
- [ ] Conectar con microservicios reales y acordar contrato final, puertos, CORS y healthcheck
- [ ] Tests de integración de la aplicación completa
- [ ] Docker y despliegue conjunto

Consulta [CONTRIBUTING.md](CONTRIBUTING.md) para el flujo de ramas, commits y Pull Requests.
