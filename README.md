# Frontend GT7

Frontend del proyecto global (Grupo 7). Permite elegir un algoritmo clásico y un tamaño de entrada y muestra el tiempo de ejecución en los seis lenguajes soportados: C++, Java, TypeScript, PHP, JavaScript y Python.

Por defecto la aplicación usa mocks dentro del navegador. El cliente HTTP está preparado para consumir microservicios reales con URLs configurables, validación de contrato y fallos parciales. También se incluye un `Dockerfile` y un `docker-compose.yml` para levantar el frontend junto a los seis microservicios.

## Requisitos

- Node.js 20 o superior (recomendado 24, ver `.nvmrc`).
- Docker y Docker Compose (opcional, para el despliegue conjunto y los tests de integración con microservicios reales).

## Puesta en marcha

```bash
npm install
npm start
```

Después abre <http://localhost:3000>.

`npm start` levanta un servidor estático con `scripts/serve.mjs`. No abras `index.html` directamente con el navegador: los módulos de JavaScript necesitan servirse por HTTP.

Si el puerto 3000 está ocupado: `PORT=3001 npm start`.

## Scripts

| Script                     | Descripción                                                  |
| -------------------------- | ------------------------------------------------------------ |
| `npm start`                | Sirve el frontend en el puerto 3000                          |
| `npm run format`           | Formatea con Prettier                                        |
| `npm run format:check`     | Comprueba el formato con Prettier                            |
| `npm run lint`             | Ejecuta ESLint                                               |
| `npm test`                 | Tests de contrato + tests unitarios y de UI                  |
| `npm run test:contract`    | Tests de contrato de los mocks con `node:test`               |
| `npm run test:unit`        | Tests unitarios y de UI con Vitest + jsdom                   |
| `npm run test:integration` | Build + tests de integración con el frontend y los servicios |
| `npm run build`            | Genera el build estático en `dist/`                          |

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

`config.js` se copia a `dist/` en el build, por lo que se puede sustituir en despliegue sin recompilar. Además, `scripts/serve.mjs` puede generar `config.js` en tiempo de ejecución a partir de variables de entorno:

| Variable                       | Descripción                                                               | Valor por defecto |
| ------------------------------ | ------------------------------------------------------------------------- | ----------------- |
| `BENCHMARK_USE_MOCKS`          | `true` fuerza mocks; `false` usa los servicios configurados               | `true`            |
| `BENCHMARK_TIMEOUT_MS`         | Timeout por petición en milisegundos                                      | `5000`            |
| `BENCHMARK_SERVICE_<LANG>_URL` | URL base que recibe el navegador para cada lenguaje (absoluta o relativa) | `''`              |
| `BENCHMARK_PROXY_<LANG>_URL`   | URL interna a la que el frontend reenvía `/services/<lang>/...`           | sin proxy         |
| `STATIC_ROOT`                  | Directorio estático servido por `scripts/serve.mjs`                       | directorio actual |

`<LANG>` es `CPP`, `JAVA`, `TYPESCRIPT`, `PHP`, `JAVASCRIPT` o `PYTHON`. Por ejemplo, `BENCHMARK_SERVICE_CPP_URL` y `BENCHMARK_PROXY_CPP_URL`.

El servidor del frontend expone `/services/<lang>/...` como proxy inverso hacia `BENCHMARK_PROXY_<LANG>_URL`. Así el navegador puede usar URLs relativas como `/services/cpp` y todas las peticiones salen del mismo origen que la página, evitando problemas de CORS con los microservicios. También expone `GET /health` con `{"status":"UP"}` para los healthchecks de Docker.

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

Hay tres suites:

- **Contrato** (`node:test`): comprueban que los mocks devuelven el JSON acordado para los 6 lenguajes y los 6 algoritmos: claves exactas, tipos, `language` en minúsculas, `size` entero, `timeMs` numérico positivo y `runs: 5`. También verifican que `mockRunBenchmark` devuelve los 6 resultados ordenados por tiempo.
- **Unitarios y de UI** (`Vitest` + `jsdom`): validación de tamaño y algoritmo, mediana y 5 ejecuciones, los 6 lenguajes, render de la tabla, orden, estados de carga/error/parcial, activación y desactivación del botón, arranque de la aplicación, lectura de configuración, cliente HTTP con POST a `/api/v1/benchmark`, validación de respuestas, timeout, fallos parciales, fallo total y fallback a mocks.
- **Integración** (`node:test`): arrancan el frontend (o usan uno levantado con `INTEGRATION_FRONTEND_URL`), comprueban el HTML y los recursos estáticos, `/health`, `config.js`, el proxy same-origin, la ejecución completa con el cliente real y los fallos parciales. Si hay URLs de microservicios reales configuradas, prueban también cada servicio directamente: healthcheck, listado de algoritmos (si existe), contrato de `POST /api/v1/benchmark` y rechazo de algoritmos desconocidos.

```bash
npm test                     # ejecuta contrato + unitarios/UI
npm run test:contract        # solo contrato
npm run test:unit            # solo unitarios/UI
npm run test:integration     # build + integración (sin servicios reales usa mocks y omite lo que falte)
```

### Tests de integración con microservicios reales

Sin variables adicionales, `npm run test:integration` construye el frontend, lo arranca en un puerto libre con la configuración estática (mocks) y ejecuta las pruebas del frontend. Para probar el conjunto completo con servicios reales:

1. Levanta el conjunto con Docker Compose: `docker compose up -d --build --wait`.
2. Exporta las URLs del frontend y de los servicios (los puertos por defecto son los de la tabla de Docker) y ejecuta `npm run test:integration`.

| Variable                           | Uso                                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------------------- |
| `INTEGRATION_FRONTEND_URL`         | URL del frontend ya levantado; si se omite, el test arranca uno local                   |
| `INTEGRATION_SERVICE_<LANG>_URL`   | URL directa de cada microservicio real para probarlo aparte del proxy                   |
| `INTEGRATION_EXPECT_REAL_SERVICES` | `true` exige que el frontend esté en modo real y ejecuta el flujo completo contra los 6 |
| `INTEGRATION_EXPECT_ALL_SERVICES`  | `true` falla si falta alguna de las seis variables `INTEGRATION_SERVICE_<LANG>_URL`     |

Ejemplo con el conjunto de Docker Compose:

```bash
INTEGRATION_FRONTEND_URL=http://localhost:3000 \
INTEGRATION_SERVICE_CPP_URL=http://localhost:8080 \
INTEGRATION_SERVICE_JAVA_URL=http://localhost:8081 \
INTEGRATION_SERVICE_TYPESCRIPT_URL=http://localhost:3001 \
INTEGRATION_SERVICE_PHP_URL=http://localhost:8082 \
INTEGRATION_SERVICE_JAVASCRIPT_URL=http://localhost:3002 \
INTEGRATION_SERVICE_PYTHON_URL=http://localhost:8000 \
INTEGRATION_EXPECT_REAL_SERVICES=true \
INTEGRATION_EXPECT_ALL_SERVICES=true \
npm run test:integration
```

El job `integration` del workflow de CI levanta el conjunto con `docker compose up -d --build --wait` y ejecuta estos tests contra los seis microservicios reales.

## Build

`npm run build` genera un build estático en `dist/` con `index.html`, `style.css`, `config.js` y `src/` listo para servir sin bundler. `dist/` está ignorado por Git.

```bash
npm run build
```

## Docker y despliegue conjunto

El repositorio incluye:

- `Dockerfile`: build multi-stage del frontend con Node 24, usuario no root y healthcheck.
- `docker-compose.yml`: frontend + microservicios C++, Java, TypeScript, PHP, JavaScript y Python, con healthchecks, red común y variables de entorno.
- `docker/python/`: microservicio Python ligero de referencia que implementa el contrato común usando solo la biblioteca estándar.
- `.env.example`: variables de Compose con sus valores por defecto.

### Arranque rápido

```bash
cp .env.example .env   # opcional
docker compose up -d --build --wait
```

Después abre <http://localhost:3000>. Para ver logs o parar el conjunto:

```bash
docker compose logs -f frontend
docker compose down --volumes --remove-orphans
```

El frontend se construye y sirve en el puerto 3000. Por defecto usa `useMocks: false`, URLs relativas `/services/<lenguaje>` y el proxy same-origin hacia los servicios de la red de Compose.

### Servicios y puertos

| Servicio     | Imagen / build                                              | Puerto interno | Puerto host por defecto          | Healthcheck            |
| ------------ | ----------------------------------------------------------- | -------------- | -------------------------------- | ---------------------- |
| `frontend`   | Build local con `Dockerfile`                                | 3000           | 3000 (`FRONTEND_PORT`)           | `GET /health`          |
| `cpp`        | `ghcr.io/i-fj-i/servicio-cpp-gt1:latest`                    | 8080           | 8080 (`CPP_SERVICE_PORT`)        | `GET /health`          |
| `java`       | `ghcr.io/barlowe90/pc-proyecto-global-servicio-java:latest` | 8080           | 8081 (`JAVA_SERVICE_PORT`)       | `GET /actuator/health` |
| `typescript` | `ghcr.io/alexcarrionn/microservicio-typescript:latest`      | 3000           | 3001 (`TYPESCRIPT_SERVICE_PORT`) | `GET /health`          |
| `php`        | `ghcr.io/oscarab6/benchmark-php:latest`                     | 8080           | 8082 (`PHP_SERVICE_PORT`)        | `GET /health`          |
| `javascript` | `ghcr.io/rmbgeuskadi/jsbench:latest`                        | 3000           | 3002 (`JAVASCRIPT_SERVICE_PORT`) | `GET /health`          |
| `python`     | Build local con `docker/python/Dockerfile`                  | 8000           | 8000 (`PYTHON_SERVICE_PORT`)     | `GET /health`          |

Las variables de imagen y puertos se pueden sobrescribir en `.env` (ver `.env.example`). El frontend espera a que los seis microservicios estén sanos antes de arrancar.

El microservicio `python` incluido en `docker/python/` es una implementación de respaldo para que el conjunto de Compose y los tests de integración puedan ejecutarse de principio a fin mientras no haya una imagen pública del equipo de Python. Implementa los seis algoritmos del contrato y se puede sustituir por la imagen oficial cuando esté disponible cambiando el bloque `build`/`image` de `python` en `docker-compose.yml` o usando otra imagen con `PYTHON_SERVICE_IMAGE`.

### Imagen del frontend por separado

```bash
docker build -t frontend-gt7 .
docker run --rm -p 3000:3000 frontend-gt7
```

Por defecto la imagen arranca con mocks (`BENCHMARK_USE_MOCKS=true`). Para apuntar a microservicios reales se pasan las variables de entorno, por ejemplo:

```bash
docker run --rm -p 3000:3000 \
  -e BENCHMARK_USE_MOCKS=false \
  -e BENCHMARK_SERVICE_CPP_URL=http://host.docker.internal:8080 \
  frontend-gt7
```

Si se usan URLs absolutas a otros orígenes, el navegador necesita CORS en esos servicios. En Compose se evita usando el proxy same-origin `/services/<lenguaje>`.

## Estructura

```text
index.html                   Formulario y tabla
style.css                    Estilos
config.js                    Configuración runtime de URLs y modo mock
Dockerfile                   Imagen multi-stage del frontend
docker-compose.yml           Frontend + seis microservicios
docker/python/               Microservicio Python de respaldo para Compose
.env.example                 Variables de entorno de Compose
src/main.js                  Punto de entrada que inicializa la aplicación
src/app.js                   Lógica de la interfaz
src/config.js                Lectura y normalización de config.js
src/api/benchmarkClient.js   Cliente HTTP, fallos parciales y validación de respuestas
src/table.js                 Render de la tabla y etiquetas
src/ui/chart.js              Gráfica de barras de tiempos por lenguaje
src/validation.js            Validación de tamaño y algoritmo
src/mocks/benchmarkMock.js   Mocks de los 6 microservicios
scripts/serve.mjs            Servidor estático, configuración runtime y proxy same-origin
scripts/build.mjs            Genera el build estático en dist/
test/benchmarkMock.contract.test.js   Tests de contrato de los mocks
test/unit/                   Tests unitarios, de UI y del cliente HTTP
test/integration/            Tests de integración del frontend y microservicios reales
vitest.config.js             Configuración de Vitest
```

## Estado y siguientes pasos

- [x] UI funcional con mocks de los 6 lenguajes
- [x] Servidor local para desarrollo
- [x] Tests de contrato de los mocks
- [x] Tests unitarios y de UI con Vitest + jsdom
- [x] Build estático en `dist/`
- [x] Cliente HTTP configurable con fallos parciales y fallback a mocks
- [x] Conectar con microservicios reales mediante configuración runtime y proxy same-origin
- [x] Tests de integración de la aplicación completa y job de CI con Docker Compose
- [x] Docker y despliegue conjunto de frontend + seis microservicios
- [ ] Integrar la imagen oficial del microservicio Python cuando esté publicada

Consulta [CONTRIBUTING.md](CONTRIBUTING.md) para el flujo de ramas, commits y Pull Requests.
