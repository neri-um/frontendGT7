import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import process from 'node:process';

const LANGUAGE_IDS = ['cpp', 'java', 'typescript', 'php', 'javascript', 'python'];
const DEFAULT_TIMEOUT_MS = 5000;
const PROXY_PREFIX = '/services/';
const FORWARDED_REQUEST_HEADERS = ['accept', 'accept-language', 'content-type'];

const root = resolve(process.cwd(), process.env.STATIC_ROOT ?? '.');
const port = Number(process.env.PORT ?? 3000);
const runtimeConfigEnabled = hasRuntimeConfig();
const proxyTargets = readProxyTargets();

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.ico', 'image/x-icon'],
]);

function parseBoolean(value, fallback) {
  if (typeof value !== 'string' || value.trim() === '') {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();

  if (['1', 'true', 'yes', 'si', 'sí', 'on'].includes(normalized)) {
    return true;
  }

  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false;
  }

  return fallback;
}

function normalizeUrl(value) {
  return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';
}

function serviceEnvKey(language) {
  return `BENCHMARK_SERVICE_${language.toUpperCase()}_URL`;
}

function proxyEnvKey(language) {
  return `BENCHMARK_PROXY_${language.toUpperCase()}_URL`;
}

function readRuntimeConfig(env = process.env) {
  const timeoutMs = Number(env.BENCHMARK_TIMEOUT_MS);
  const services = {};

  for (const language of LANGUAGE_IDS) {
    services[language] = normalizeUrl(env[serviceEnvKey(language)]);
  }

  return {
    useMocks: parseBoolean(env.BENCHMARK_USE_MOCKS, true),
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
    services,
  };
}

function hasRuntimeConfig(env = process.env) {
  const keys = [
    'BENCHMARK_USE_MOCKS',
    'BENCHMARK_TIMEOUT_MS',
    ...LANGUAGE_IDS.map(serviceEnvKey),
    ...LANGUAGE_IDS.map(proxyEnvKey),
  ];

  return keys.some((key) => env[key] !== undefined && env[key] !== '');
}

function readProxyTargets(env = process.env) {
  const targets = new Map();

  for (const language of LANGUAGE_IDS) {
    const value = normalizeUrl(env[proxyEnvKey(language)]);

    if (!value) {
      continue;
    }

    try {
      const url = new URL(value);

      if (url.protocol === 'http:' || url.protocol === 'https:') {
        targets.set(language, url);
      }
    } catch {
      console.warn(`Ignorando URL de proxy no válida para ${language}: ${value}`);
    }
  }

  return targets;
}

function buildConfigScript() {
  const config = readRuntimeConfig();

  return `globalThis.__BENCHMARK_CONFIG__ = ${JSON.stringify(config, null, 2)};\n`;
}

function resolvePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const filePath = resolve(root, relative);

  if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
    return null;
  }

  return filePath;
}

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
  });
  response.end(message);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(payload));
}

function matchProxyPath(pathname) {
  if (!pathname.startsWith(PROXY_PREFIX)) {
    return null;
  }

  const remainder = pathname.slice(PROXY_PREFIX.length);
  const slashIndex = remainder.indexOf('/');
  const language = slashIndex === -1 ? remainder : remainder.slice(0, slashIndex);
  const suffix = slashIndex === -1 ? '' : remainder.slice(slashIndex);

  return { language, suffix };
}

function buildUpstreamUrl(target, suffix, search) {
  const url = new URL(target.href);
  const basePath = target.pathname.replace(/\/+$/, '');
  const extraPath = (suffix ?? '').replace(/^\/+/, '');

  url.pathname = `${basePath}/${extraPath}`.replace(/\/{2,}/g, '/');
  url.search = search;

  return url;
}

async function readRequestBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}

async function proxyRequest(request, response, target, suffix, search) {
  const method = request.method ?? 'GET';
  const headers = {};

  for (const name of FORWARDED_REQUEST_HEADERS) {
    if (request.headers[name]) {
      headers[name] = request.headers[name];
    }
  }

  const options = { method, headers };

  if (method !== 'GET' && method !== 'HEAD') {
    options.body = await readRequestBody(request);
  }

  const upstreamUrl = buildUpstreamUrl(target, suffix, search);

  try {
    const upstream = await fetch(upstreamUrl, options);
    const body = method === 'HEAD' ? undefined : Buffer.from(await upstream.arrayBuffer());

    response.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(body);
  } catch (error) {
    console.error(`Error al reenviar la petición a ${upstreamUrl.origin}:`, error);
    sendJson(response, 502, {
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Servicio no disponible',
      },
    });
  }
}

async function handleRequest(request, response) {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);

  if (url.pathname === '/health') {
    sendJson(response, 200, { status: 'UP' });
    return;
  }

  if (url.pathname === '/config.js' && runtimeConfigEnabled) {
    response.writeHead(200, {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(buildConfigScript());
    return;
  }

  const proxyMatch = matchProxyPath(url.pathname);

  if (proxyMatch) {
    const target = proxyTargets.get(proxyMatch.language);

    if (!target) {
      sendJson(response, 404, {
        error: {
          code: 'UNKNOWN_SERVICE',
          message: 'Servicio no configurado',
        },
      });
      return;
    }

    await proxyRequest(request, response, target, proxyMatch.suffix, url.search);
    return;
  }

  const filePath = resolvePath(url.pathname);

  if (!filePath) {
    sendText(response, 400, 'Ruta no válida');
    return;
  }

  try {
    const content = await readFile(filePath);
    const contentType = MIME_TYPES.get(extname(filePath)) ?? 'application/octet-stream';
    response.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    });
    response.end(content);
  } catch {
    sendText(response, 404, 'Archivo no encontrado');
  }
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error('Error no controlado al atender una petición:', error);

    if (!response.headersSent) {
      sendJson(response, 500, {
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Error interno del servidor',
        },
      });
    } else {
      response.end();
    }
  });
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`El puerto ${port} ya está en uso. Prueba con PORT=3001 npm run start.`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});

server.listen(port, () => {
  const address = server.address();
  const activePort = typeof address === 'object' && address ? address.port : port;

  console.log(`Frontend disponible en http://localhost:${activePort}`);
});
