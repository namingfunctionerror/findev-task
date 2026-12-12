import { Component, computed, inject } from '@angular/core';
import { ProducerService } from '../core/producer/producer-service';
import { Button } from '../shared/button';
import { imbalanceTone, ImbalancePipe, PricePipe, VolumePipe } from '../shared/formatting';
import { Panel } from '../shared/panel';
import { ProducerStatus } from './producer-status';
import { OrderBook } from './order-book';
import { TickerChart } from './ticker-chart';
import { TickerHistory } from './ticker-history';

/** Live market table with the producer status and the Pause/Resume control. */
@Component({
  selector: 'app-dashboard-page',
  imports: [
    Button,
    Panel,
    ProducerStatus,
    PricePipe,
    VolumePipe,
    ImbalancePipe,
    TickerChart,
    OrderBook,
  ],
  templateUrl: './dashboard-page.html',
  styles: `
    .row-selectable {
      cursor: pointer;
    }
    .row-selectable:focus-visible {
      outline: var(--focus-ring);
      outline-offset: -1px;
    }
    .row-selected > * {
      background: var(--color-surface-hover);
    }
    .row-selected > th {
      box-shadow: inset 2px 0 0 var(--color-positive);
    }
    .detail {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
      gap: var(--space-16);
      margin-top: var(--space-16);
    }
    .detail__empty {
      padding: var(--space-16) var(--space-20);
      color: var(--color-text-secondary);
    }
    .chart-hint {
      margin-top: var(--space-12);
      font-size: var(--font-size-12);
      color: var(--color-text-secondary);
    }
  `,
})
export class DashboardPage {
  protected readonly producer = inject(ProducerService);
  protected readonly imbalanceTone = imbalanceTone;
  protected readonly history = inject(TickerHistory);

  protected readonly paused = computed(() => this.producer.status().state === 'paused');
  /** Pause/Resume works only while a run is running or paused. */
  protected readonly controlDisabled = computed(() => {
    const state = this.producer.status().state;
    return state === 'starting' || state === 'error';
  });

  /** The error line under the panel header: a stopped producer, or skipped batches. */
  protected readonly alert = computed(() => {
    const status = this.producer.status();
    if (status.state === 'error') {
      const hint =
        status.phase === 'init'
          ? 'Reload the page to try again.'
          : 'Apply settings to start a new run.';
      return `${withPeriod(status.message)} ${hint}`;
    }
    const dropped = this.producer.droppedBatches();
    if (dropped === 0) return null;
    const what = dropped === 1 ? 'batch failed and was skipped' : 'batches failed and were skipped';
    const last = this.producer.lastBatchError();
    return last === null ? `${dropped} ${what}.` : `${dropped} ${what}. Last error: ${last}`;
  });

  /** Text of the single row shown while there are no instrument rows. */
  protected readonly placeholder = computed(() =>
    this.producer.status().state === 'error' ? 'No data.' : 'Waiting for data…',
  );

  /** Latest snapshot row of the selected instrument. */
  protected readonly selectedRow = computed(() => {
    const symbol = this.history.selected();
    return this.producer.rows().find((row) => row.symbol === symbol) ?? null;
  });

  protected select(symbol: string): void {
    this.history.selected.update((current) => (current === symbol ? null : symbol));
  }

  protected toggle(): void {
    if (this.paused()) this.producer.resume();
    else this.producer.pause();
  }
}

function withPeriod(message: string): string {
  return /[.!?]$/.test(message) ? message : `${message}.`;
}
