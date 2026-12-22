import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { ALGORITHMS } from '../../src/mocks/benchmarkMock.js';

const INDEX_HTML = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
const BODY_HTML = INDEX_HTML.match(/<body>([\s\S]*?)<\/body>/i)?.[1] ?? '';

const RESULTS = [
  { language: 'cpp', algorithm: 'mergesort', size: 1000, timeMs: 1.2, runs: 5 },
  { language: 'java', algorithm: 'mergesort', size: 1000, timeMs: 12.3, runs: 5 },
  { language: 'typescript', algorithm: 'mergesort', size: 1000, timeMs: 18.4, runs: 5 },
  { language: 'php', algorithm: 'mergesort', size: 1000, timeMs: 21.5, runs: 5 },
  { language: 'javascript', algorithm: 'mergesort', size: 1000, timeMs: 32.6, runs: 5 },
  { language: 'python', algorithm: 'mergesort', size: 1000, timeMs: 45.7, runs: 5 },
];

const SUCCESS_OUTCOME = { results: RESULTS, failures: [] };

function mount() {
  document.body.innerHTML = BODY_HTML.replace(/<script[\s\S]*?<\/script>/gi, '');
}

function getElement(id) {
  return document.getElementById(id);
}

function submit() {
  const event = new Event('submit', { bubbles: true, cancelable: true });
  getElement('benchmark-form').dispatchEvent(event);
  return event;
}

async function flush() {
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

beforeEach(() => {
  mount();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('createApp', () => {
  it('valida sus dependencias obligatorias', () => {
    expect(() => createApp({})).toThrow('createApp requiere un document');
    expect(() => createApp({ document, runBenchmark: vi.fn() })).toThrow(
      'createApp requiere una lista de algoritmos',
    );
    expect(() => createApp({ document, algorithms: ALGORITHMS })).toThrow(
      'createApp requiere una función runBenchmark',
    );
  });

  it('falla si faltan elementos obligatorios del DOM', () => {
    document.body.innerHTML = '<form id="benchmark-form"></form>';

    expect(() => createApp({ document, algorithms: ALGORITHMS, runBenchmark: vi.fn() })).toThrow(
      'No se encontró el elemento #algorithm',
    );
  });

  it('rellena el selector con los algoritmos y selecciona mergesort por defecto', () => {
    createApp({ document, algorithms: ALGORITHMS, runBenchmark: vi.fn() });

    const select = getElement('algorithm');
    const options = [...select.options];

    expect(options.map((option) => option.value)).toEqual(ALGORITHMS);
    expect(options.map((option) => option.textContent)).toEqual([
      'MergeSort',
      'QuickSort',
      'InsertionSort',
      'SelectionSort',
      'Fibonacci',
      'Multiplicación de matrices',
    ]);
    expect(select.value).toBe('mergesort');
  });

  it('rechaza un tamaño inválido sin ejecutar el benchmark y limpia la tabla', async () => {
    const runBenchmark = vi.fn();
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });
    getElement('size').value = '1.5';
    document.querySelector('tbody').innerHTML = '<tr><td>anterior</td></tr>';

    const event = submit();

    expect(event.defaultPrevented).toBe(true);
    expect(runBenchmark).not.toHaveBeenCalled();
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(getElement('status').dataset.state).toBe('error');
    expect(getElement('status').textContent).toBe('Introduce un tamaño entero mayor que 0.');
    expect(getElement('run').disabled).toBe(false);
  });

  it('rechaza un algoritmo inválido sin ejecutar el benchmark', async () => {
    const runBenchmark = vi.fn();
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });

    const invalidOption = document.createElement('option');
    invalidOption.value = 'invalido';
    invalidOption.textContent = 'Inválido';
    getElement('algorithm').append(invalidOption);
    getElement('algorithm').value = 'invalido';
    getElement('size').value = '1000';

    submit();

    expect(runBenchmark).not.toHaveBeenCalled();
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(getElement('status').dataset.state).toBe('error');
    expect(getElement('status').textContent).toBe('Selecciona un algoritmo válido.');
  });

  it('ejecuta el benchmark con el algoritmo y tamaño elegidos y renderiza los resultados', async () => {
    const runBenchmark = vi.fn().mockResolvedValue(SUCCESS_OUTCOME);
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });
    getElement('algorithm').value = 'quicksort';
    getElement('size').value = '2000';

    submit();
    await flush();

    expect(runBenchmark).toHaveBeenCalledWith({ algorithm: 'quicksort', size: 2000 });
    const rows = [...document.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(6);
    expect([...rows[0].querySelectorAll('td')].map((cell) => cell.textContent)).toEqual([
      'C++',
      'MergeSort',
      '1000',
      '1.20',
      '5',
    ]);
    expect(getElement('status').dataset.state).toBe('ok');
    expect(getElement('status').textContent).toContain('QuickSort');
    expect(getElement('run').disabled).toBe(false);
  });

  it('deshabilita el botón y muestra el estado de carga mientras se ejecuta', async () => {
    let resolveRun;
    const runBenchmark = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveRun = resolve;
        }),
    );
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });
    getElement('size').value = '1000';

    submit();

    expect(getElement('run').disabled).toBe(true);
    expect(getElement('status').dataset.state).toBe('loading');
    expect(getElement('status').textContent).toBe('Ejecutando los 6 servicios...');
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);

    resolveRun(SUCCESS_OUTCOME);
    await flush();

    expect(getElement('run').disabled).toBe(false);
    expect(getElement('status').dataset.state).toBe('ok');
    expect(document.querySelectorAll('tbody tr')).toHaveLength(6);
  });

  it('muestra resultados parciales si falla alguno de los servicios', async () => {
    const runBenchmark = vi.fn().mockResolvedValue({
      results: RESULTS.slice(0, 5),
      failures: [{ language: 'python', message: 'HTTP 500' }],
    });
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });
    getElement('size').value = '1000';

    submit();
    await flush();

    expect(document.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(getElement('status').dataset.state).toBe('partial');
    expect(getElement('status').textContent).toContain('Servicios con error: Python.');
    expect(getElement('run').disabled).toBe(false);
  });

  it('muestra un error si fallan todos los servicios', async () => {
    const runBenchmark = vi.fn().mockResolvedValue({
      results: [],
      failures: [
        { language: 'java', message: 'HTTP 500' },
        { language: 'python', message: 'Tiempo de espera agotado (5000 ms)' },
      ],
    });
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });
    getElement('size').value = '1000';

    submit();
    await flush();

    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(getElement('status').dataset.state).toBe('error');
    expect(getElement('status').textContent).toContain('No se pudo obtener ningún resultado');
    expect(getElement('status').textContent).toContain('Java (HTTP 500)');
    expect(getElement('run').disabled).toBe(false);
  });

  it('muestra el error, limpia la tabla y reactiva el botón si falla el benchmark', async () => {
    const runBenchmark = vi.fn().mockRejectedValue(new Error('servicio caído'));
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });
    getElement('size').value = '1000';

    submit();
    await flush();

    expect(getElement('status').dataset.state).toBe('error');
    expect(getElement('status').textContent).toBe('Error: servicio caído');
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(getElement('run').disabled).toBe(false);
  });

  it('convierte en texto los errores que no son instancias de Error', async () => {
    const runBenchmark = vi.fn().mockRejectedValue('fallo de red');
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });
    getElement('size').value = '1000';

    submit();
    await flush();

    expect(getElement('status').textContent).toBe('Error: fallo de red');
    expect(getElement('run').disabled).toBe(false);
  });

  it('dibuja la gráfica y la vacía ante un error de validación', async () => {
    const runBenchmark = vi.fn().mockResolvedValue(SUCCESS_OUTCOME);
    createApp({ document, algorithms: ALGORITHMS, runBenchmark });

    submit();
    await flush();
    expect(document.querySelectorAll('#chart rect')).toHaveLength(6);

    getElement('size').value = '0';
    submit();
    expect(getElement('chart').children).toHaveLength(0);
  });
});

describe('arranque de main.js', () => {
  it('inicializa la aplicación real sobre el DOM de index.html', async () => {
    vi.resetModules();

    await import('../../src/main.js');

    expect(getElement('algorithm').options).toHaveLength(6);
    expect(getElement('algorithm').value).toBe('mergesort');
    expect(getElement('status').dataset.state).toBe('idle');
  });
});
