import { describe, expect, it } from 'vitest';

import { clearChart, computeBars, renderChart } from '../../src/ui/chart.js';

const RESULTS = [
  { language: 'python', timeMs: 40 },
  { language: 'java', timeMs: 10 },
];

describe('chart', () => {
  it('ordena de menor a mayor y escala respecto al máximo', () => {
    expect(computeBars(RESULTS, 400)).toEqual([
      { label: 'Java · 10,00 ms', width: 100 },
      { label: 'Python · 40,00 ms', width: 400 },
    ]);
  });

  it('dibuja las barras con nombre accesible y las limpia', () => {
    const container = document.createElement('div');

    renderChart(container, RESULTS);

    expect(container.querySelectorAll('rect')).toHaveLength(2);
    expect(container.querySelector('svg').getAttribute('aria-label')).toContain('Java · 10,00 ms');

    clearChart(container);

    expect(container.children).toHaveLength(0);
  });
});
