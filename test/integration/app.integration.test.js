import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { createBenchmarkClient, validateBenchmarkResponse } from '../../src/api/benchmarkClient.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LANGUAGE_IDS = ['cpp', 'java', 'typescript', 'php', 'javascript', 'python'];
const HEALTH_PATHS = {
  cpp: '/health',
  java: '/actuator/health',
  typescript: '/health',
  php: '/health',
  javascript: '/health',
  python: '/health',
};
const ALGORITHM = 'mergesort';
const BENCHMARK_SIZE = 1000;
const EXTERNAL_FRONTEND_URL = normalizeUrl(process.env.INTEGRATION_FRONTEND_URL);
const EXPECT_REAL_SERVICES = process.env.INTEGRATION_EXPECT_REAL_SERVICES === 'true';
const EXPECT_ALL_SERVICES = process.env.INTEGRATION_EXPECT_ALL_SERVICES === 'true';

let frontendBaseUrl = EXTERNAL_FRONTEND_URL;
let frontendProcess = null;

function normalizeUrl(value) {
  return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';
}

function serviceUrl(language) {
  return normalizeUrl(process.env[`INTEGRATION_SERVICE_${language.toUpperCase()}_URL`]);
}

function startFrontend() {
  return access(resolve(ROOT, 'dist', 'index.html')).then(
    () => {
      const env = Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) => !key.startsWith('BENCHMARK_') && key !== 'STATIC_ROOT',
        ),
      );

      env.PORT = '0';
      env.STATIC_ROOT = resolve(ROOT, 'dist');

      const child = spawn(process.execPath, ['scripts/serve.mjs'], {
        cwd: ROOT,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';

      return new Promise((resolvePromise, reject) => {
        let settled = false;
        const timeout = setTimeout(() => {
          if (settled) {
            return;
          }
          settled = true;
          child.kill();
          reject(
            new Error(`El frontend no arrancó a tiempo.\nstdout: ${stdout}\nstderr: ${stderr}`),
          );
        }, 10_000);

        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
          stdout += chunk;
          const match = stdout.match(/Frontend disponible en (http:\/\/localhost:\d+)/);

          if (match && !settled) {
            settled = true;
            clearTimeout(timeout);
            frontendProcess = child;
            resolvePromise(normalizeUrl(match[1]));
          }
        });

        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => {
          stderr += chunk;
        });

        child.once('error', (error) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(error);
          }
        });

        child.once('exit', (code, signal) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(
              new Error(
                `El frontend terminó antes de arrancar (code=${code}, signal=${signal}).\nstdout: ${stdout}\nstderr: ${stderr}`,
              ),
            );
          }
        });
      });
    },
    () => {
      throw new Error('Falta dist/. Ejecuta npm run build antes de los tests de integración.');
    },
  );
}

async function fetchFrontendConfig() {
  const response = await fetch(`${frontendBaseUrl}/config.js`);
  assert.equal(response.status, 200);

  const script = await response.text();
  const config = vm.runInNewContext(
    `${script}\n;globalThis.__BENCHMARK_CONFIG__`,
    {},
    { timeout: 1000 },
  );

  assert.ok(config && typeof config === 'object');
  return config;
}

function createBrowserFetch(baseUrl) {
  return (input, init) => fetch(new URL(String(input), `${baseUrl}/`), init);
}

async function waitForHealth(url) {
  let lastError;

  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      const response = await fetch(url);

      if (response.ok) {
        return await response.json();
      }

      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }

    if (attempt < 10) {
      await delay(500);
    }
  }

  throw new Error(
    `No se pudo consultar ${url}: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

before(async () => {
  if (!frontendBaseUrl) {
    frontendBaseUrl = await startFrontend();
  }
});

after(async () => {
  if (!frontendProcess) {
    return;
  }

  const child = frontendProcess;
  frontendProcess = null;

  if (child.exitCode !== null) {
    return;
  }

  await new Promise((resolveExit) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolveExit();
    }, 5000);

    child.once('exit', () => {
      clearTimeout(timer);
      resolveExit();
    });

    child.kill('SIGTERM');
  });
});

test('sirve la aplicación completa y sus recursos estáticos', async () => {
  const response = await fetch(`${frontendBaseUrl}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^text\/html/);

  const html = await response.text();
  assert.match(html, /Comparador de algoritmos/);
  assert.match(html, /config\.js/);
  assert.match(html, /src\/main\.js/);

  for (const [path, contentType] of [
    ['/style.css', /^text\/css/],
    ['/config.js', /javascript/],
    ['/src/main.js', /javascript/],
    ['/src/api/benchmarkClient.js', /javascript/],
  ]) {
    const asset = await fetch(`${frontendBaseUrl}${path}`);
    assert.equal(asset.status, 200, `${path} debe responder 200`);
    assert.match(asset.headers.get('content-type') ?? '', contentType);
  }
});

test('expone un healthcheck para Docker', async () => {
  const response = await fetch(`${frontendBaseUrl}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'UP' });
});

test('config.js se genera desde las variables de entorno en modo real', async () => {
  const config = await fetchFrontendConfig();

  assert.equal(typeof config.useMocks, 'boolean');
  assert.ok(Number.isFinite(config.timeoutMs) && config.timeoutMs > 0);
  assert.deepEqual(Object.keys(config.services).sort(), [...LANGUAGE_IDS].sort());

  if (EXPECT_REAL_SERVICES) {
    assert.equal(config.useMocks, false);

    for (const language of LANGUAGE_IDS) {
      assert.ok(config.services[language], `${language} debe tener URL configurada`);
    }
  } else {
    assert.equal(config.useMocks, true);
  }
});

test(
  'ejecuta un benchmark completo contra los seis microservicios reales',
  { skip: !EXPECT_REAL_SERVICES },
  async () => {
    const config = await fetchFrontendConfig();
    const client = createBenchmarkClient({
      config,
      fetchImpl: createBrowserFetch(frontendBaseUrl),
    });

    const outcome = await client.runBenchmark({ algorithm: ALGORITHM, size: BENCHMARK_SIZE });
    assert.deepEqual(outcome.failures, []);
    assert.equal(outcome.results.length, LANGUAGE_IDS.length);

    const resultsByLanguage = new Map(outcome.results.map((result) => [result.language, result]));

    for (const language of LANGUAGE_IDS) {
      const result = resultsByLanguage.get(language);
      assert.ok(result, `falta el resultado de ${language}`);
      validateBenchmarkResponse(result, {
        language,
        algorithm: ALGORITHM,
        size: BENCHMARK_SIZE,
      });
    }

    for (let index = 1; index < outcome.results.length; index += 1) {
      assert.ok(
        outcome.results[index - 1].timeMs <= outcome.results[index].timeMs,
        'los resultados deben quedar ordenados por tiempo',
      );
    }
  },
);

test(
  'mantiene resultados parciales si un servicio real falla',
  { skip: !EXPECT_REAL_SERVICES },
  async () => {
    const config = await fetchFrontendConfig();
    const brokenConfig = {
      ...config,
      services: { ...config.services, python: '/services/no-existe' },
    };
    const client = createBenchmarkClient({
      config: brokenConfig,
      fetchImpl: createBrowserFetch(frontendBaseUrl),
    });

    const outcome = await client.runBenchmark({ algorithm: ALGORITHM, size: BENCHMARK_SIZE });
    assert.equal(outcome.results.length, LANGUAGE_IDS.length - 1);
    assert.equal(outcome.failures.length, 1);
    assert.equal(outcome.failures[0].language, 'python');
    assert.match(outcome.failures[0].message, /404/);
    assert.deepEqual(
      outcome.results.map((result) => result.language).sort(),
      LANGUAGE_IDS.filter((language) => language !== 'python').sort(),
    );
  },
);

test(
  'el proxy same-origin reenvía el health de los seis servicios',
  { skip: !EXPECT_REAL_SERVICES },
  async () => {
    for (const language of LANGUAGE_IDS) {
      const response = await fetch(
        `${frontendBaseUrl}/services/${language}${HEALTH_PATHS[language]}`,
      );
      assert.equal(response.status, 200, `health de ${language}`);
      assert.deepEqual(await response.json(), { status: 'UP' });
    }
  },
);

if (EXPECT_ALL_SERVICES) {
  test('están configuradas las URLs de los seis microservicios', () => {
    const missing = LANGUAGE_IDS.filter((language) => !serviceUrl(language));
    assert.deepEqual(
      missing,
      [],
      `Faltan variables INTEGRATION_SERVICE_*_URL para: ${missing.join(', ')}`,
    );
  });
}

for (const language of LANGUAGE_IDS) {
  const baseUrl = serviceUrl(language);

  test(`microservicio real ${language}`, { skip: !baseUrl }, async (t) => {
    await t.test('responde UP en el healthcheck', async () => {
      const payload = await waitForHealth(`${baseUrl}${HEALTH_PATHS[language]}`);
      assert.deepEqual(payload, { status: 'UP' });
    });

    await t.test('lista los algoritmos implementados si el endpoint existe', async (subtest) => {
      const response = await fetch(`${baseUrl}/api/v1/algorithms`);

      if (response.status === 404) {
        subtest.diagnostic(`${language} no publica /api/v1/algorithms; se omite la comprobación`);
        return;
      }

      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.ok(Array.isArray(payload.algorithms));
      assert.ok(payload.algorithms.includes(ALGORITHM), `${language} debe ofrecer ${ALGORITHM}`);
    });

    await t.test('cumple el contrato en POST /api/v1/benchmark', async () => {
      const response = await fetch(`${baseUrl}/api/v1/benchmark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ algorithm: ALGORITHM, size: BENCHMARK_SIZE }),
      });

      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') ?? '', /^application\/json/);

      const payload = await response.json();
      validateBenchmarkResponse(payload, {
        language,
        algorithm: ALGORITHM,
        size: BENCHMARK_SIZE,
      });
    });

    await t.test('rechaza un algoritmo desconocido con un error JSON 4xx', async () => {
      const response = await fetch(`${baseUrl}/api/v1/benchmark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ algorithm: 'algoritmo-inexistente', size: 10 }),
      });

      assert.ok(
        response.status >= 400 && response.status < 500,
        `estado inesperado: ${response.status}`,
      );
      assert.match(response.headers.get('content-type') ?? '', /^application\/json/);

      const payload = await response.json();
      assert.ok(payload && typeof payload === 'object');
    });
  });
}
