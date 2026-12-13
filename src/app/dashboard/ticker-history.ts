import { effect, inject, Service, signal } from '@angular/core';
import { ProducerService } from '../core/producer/producer-service';

/** One chart point: wall-clock time in seconds and prices in cents. */
export interface TickerPoint {
  time: number;
  lastPriceCents: number | null;
  vwapCents: number | null;
}

/** Time window kept per instrument, in seconds; older points are dropped. */
export const HISTORY_WINDOW_S = 7 * 60;

/**
 * Experimental: keeps a bounded, in-memory history of last price and VWAP
 * per instrument, sampled from the producer's snapshots on the main thread.
 * A new run (Apply) clears it.
 */
@Service()
export class TickerHistory {
  private readonly producer = inject(ProducerService);
  private readonly history = new Map<string, TickerPoint[]>();
  private lastTime = 0;

  /** Bumped after every recorded snapshot so readers can react. */
  readonly version = signal(0);
  /** Selected instrument symbol, or `null`. */
  readonly selected = signal<string | null>(null);

  constructor() {
    effect(() => {
      // A new settings object means Apply started a new run.
      this.producer.settings();
      this.history.clear();
      this.version.update((v) => v + 1);
    });
    effect(() => {
      const rows = this.producer.rows();
      if (rows.length === 0) return;
      // Strictly increasing times, as the chart requires.
      const time = Math.max(Date.now() / 1000, this.lastTime + 0.001);
      this.lastTime = time;
      for (const row of rows) {
        let points = this.history.get(row.symbol);
        if (!points) {
          points = [];
          this.history.set(row.symbol, points);
        }
        points.push({ time, lastPriceCents: row.lastPriceCents, vwapCents: row.vwapCents });
        const cutoff = time - HISTORY_WINDOW_S;
        const stale = points.findIndex((p) => p.time >= cutoff);
        if (stale > 0) points.splice(0, stale);
      }
      this.version.update((v) => v + 1);
    });
  }

  /** History of one instrument, oldest first. */
  points(symbol: string): readonly TickerPoint[] {
    return this.history.get(symbol) ?? [];
  }
}
