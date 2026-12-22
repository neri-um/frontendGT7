import { LANGUAGE_LABELS } from '../table.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ROW_HEIGHT = 44;
const BAR_HEIGHT = 12;

export function formatTime(timeMs) {
  return `${timeMs.toFixed(2).replace('.', ',')} ms`;
}

export function computeBars(results, maxWidth) {
  const maxTime = Math.max(...results.map((result) => result.timeMs));

  return [...results]
    .sort((a, b) => a.timeMs - b.timeMs)
    .map((result) => ({
      label: `${LANGUAGE_LABELS[result.language] ?? result.language} · ${formatTime(result.timeMs)}`,
      width: (result.timeMs / maxTime) * maxWidth,
    }));
}

function createSvgElement(document, name, attributes) {
  const element = document.createElementNS(SVG_NS, name);

  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }

  return element;
}

export function clearChart(container) {
  container.replaceChildren();
}

export function renderChart(container, results) {
  if (results.length === 0) {
    clearChart(container);
    return;
  }

  const document = container.ownerDocument;
  const bars = computeBars(results, 100);
  const title = document.createElement('h2');
  title.textContent = 'Tiempos por lenguaje';

  const svg = createSvgElement(document, 'svg', {
    width: '100%',
    height: bars.length * ROW_HEIGHT,
    role: 'img',
    'aria-label': `Tiempos por lenguaje: ${bars.map((bar) => bar.label).join(', ')}`,
  });

  bars.forEach((bar, index) => {
    const y = index * ROW_HEIGHT;
    const [language, time] = bar.label.split(' · ');
    const className = index === 0 ? 'fastest' : '';

    const name = createSvgElement(document, 'text', { x: 0, y: y + 14, class: className });
    name.textContent = index === 0 ? `${language} · más rápido` : language;

    const value = createSvgElement(document, 'text', {
      x: '100%',
      y: y + 14,
      'text-anchor': 'end',
      class: 'time',
    });
    value.textContent = time;

    const rect = createSvgElement(document, 'rect', {
      x: 0,
      y: y + 22,
      width: `${bar.width}%`,
      height: BAR_HEIGHT,
      rx: BAR_HEIGHT / 2,
      class: className,
    });

    svg.append(name, value, rect);
  });

  container.replaceChildren(title, svg);
}
