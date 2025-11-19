export class Perf {
  private samples: number[] = [];

  start(label: string) {
    performance.mark(`${label}-s`);
  }

  end(label: string) {
    performance.mark(`${label}-e`);
    performance.measure(label, `${label}-s`, `${label}-e`);
    const measures = performance.getEntriesByName(label);
    const latest = measures[measures.length - 1];
    if (latest) this.samples.push(latest.duration);
    performance.clearMarks(`${label}-s`);
    performance.clearMarks(`${label}-e`);
    performance.clearMeasures(label);
  }

  p95(): number {
    if (!this.samples.length) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const idx = Math.ceil(0.95 * sorted.length) - 1;
    return sorted[Math.max(0, idx)];
  }

  count(): number {
    return this.samples.length;
  }
}
