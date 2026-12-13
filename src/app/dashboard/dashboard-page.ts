import { Component, computed, inject } from '@angular/core';
import { MetricsRow } from '../core/metrics/metrics-aggregator';
import { ProducerErrorPhase } from '../core/producer/producer-protocol';
import { ProducerService } from '../core/producer/producer-service';
import { Button } from '../shared/button/button';
import {
  formatImbalance,
  formatPrice,
  formatVolume,
  imbalanceTone,
} from '../shared/formatting/formatting';
import { Panel } from '../shared/panel/panel';
import { Table, TableColumn } from '../shared/table/table';
import { ProducerStatus } from './producer-status/producer-status';
import { OrderBook } from './order-book';
import { TickerChart } from './ticker-chart';
import { TickerHistory } from './ticker-history';

/** Live market table with the producer status and the Pause/Resume control. */
@Component({
  selector: 'app-dashboard-page',
  imports: [Button, Panel, ProducerStatus, Table, TickerChart, OrderBook],
  template: `
    <h1 class="visually-hidden">Dashboard</h1>
    <app-panel heading="Market" [error]="error()" [warning]="warning()">
      <app-producer-status panelActions [status]="producer.status()" />
      <button
        appButton
        panelActions
        type="button"
        [variant]="paused() ? 'primary' : 'secondary'"
        [disabled]="controlDisabled()"
        (click)="toggle()"
      >
        {{ paused() ? 'Resume' : 'Pause' }}
      </button>
      <app-table
        [columns]="columns"
        [rows]="producer.rows()"
        [trackBy]="bySymbol"
        [emptyMessage]="placeholder()"
        caption="Market data"
        [selectedKey]="history.selected()"
        (rowSelect)="select($event.symbol)"
      />
    </app-panel>
    @if (history.selected(); as symbol) {
      <div class="detail">
        <app-panel [heading]="symbol + ' · chart · last 7 minutes'">
          <button
            appButton
            panelActions
            type="button"
            variant="secondary"
            (click)="history.selected.set(null)"
          >
            Close
          </button>
          <app-ticker-chart [symbol]="symbol" />
        </app-panel>
        <app-panel [heading]="symbol + ' · order book'">
          @if (selectedRow(); as row) {
            <app-order-book [row]="row" />
          } @else {
            <p class="detail__empty">No data.</p>
          }
        </app-panel>
      </div>
    } @else {
      <p class="chart-hint">Click a row to see its chart.</p>
    }
  `,
  styles: `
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
  protected readonly columns = MARKET_COLUMNS;
  protected readonly bySymbol = (row: MetricsRow) => row.symbol;
  protected readonly history = inject(TickerHistory);

  /** Latest snapshot row of the selected instrument. */
  protected readonly selectedRow = computed(() => {
    const symbol = this.history.selected();
    return this.producer.rows().find((row) => row.symbol === symbol) ?? null;
  });

  protected select(symbol: string): void {
    this.history.selected.update((current) => (current === symbol ? null : symbol));
  }

  protected readonly paused = computed(() => this.producer.status().state === 'paused');
  /** Pause/Resume works only while a run is running or paused. */
  protected readonly controlDisabled = computed(() => {
    const state = this.producer.status().state;
    return state === 'starting' || state === 'error';
  });

  /** The error line under the panel header: the producer stopped. */
  protected readonly error = computed(() => {
    const status = this.producer.status();
    if (status.state !== 'error') return null;
    return `${withPeriod(status.message)} ${ERROR_HINTS[status.phase]}`;
  });

  /** The warning line: batches were skipped while the run goes on (ADR 0008). */
  protected readonly warning = computed(() => {
    if (this.producer.status().state === 'error') return null;
    const dropped = this.producer.droppedBatches();
    if (dropped === 0) return null;
    const what = dropped === 1 ? 'batch failed and was skipped' : 'batches failed and were skipped';
    const last = this.producer.lastBatchError();
    return last === null ? `${dropped} ${what}.` : `${dropped} ${what}. Last error: ${last}`;
  });

  /**
   * Text of the single row shown while there are no instrument rows. The
   * symbols come from the Wasm generator, so until the Worker's first snapshot
   * of a run (posted right after Apply, with `—` and volume 0 per instrument)
   * there are no rows to fill with `—`; see ADR 0012, "Empty table".
   */
  protected readonly placeholder = computed(() =>
    this.producer.status().state === 'error' ? 'No data.' : 'Waiting for data…',
  );

  protected toggle(): void {
    if (this.paused()) this.producer.resume();
    else this.producer.pause();
  }
}

/** A price column whose `—` is muted when the price is unavailable. */
function priceColumn(
  id: string,
  header: string,
  cents: (row: MetricsRow) => number | null,
): TableColumn<MetricsRow> {
  return {
    id,
    header,
    align: 'end',
    value: (row) => formatPrice(cents(row)),
    cellClass: (row) => (cents(row) === null ? 'value-unavailable' : ''),
  };
}

const MARKET_COLUMNS: readonly TableColumn<MetricsRow>[] = [
  { id: 'symbol', header: 'Instrument', rowHeader: true, value: (row) => row.symbol },
  priceColumn('lastPrice', 'Last price', (row) => row.lastPriceCents),
  priceColumn('spread', 'Spread', (row) => row.spreadCents),
  { id: 'volume', header: 'Volume', align: 'end', value: (row) => formatVolume(row.volume) },
  priceColumn('vwap', 'VWAP', (row) => row.vwapCents),
  {
    id: 'imbalance',
    header: 'Imbalance',
    align: 'end',
    value: (row) => formatImbalance(row.imbalance),
    cellClass: (row) => `value-${imbalanceTone(row.imbalance)}`,
  },
];

/** What the user can do after each kind of producer error. */
const ERROR_HINTS: Record<ProducerErrorPhase, string> = {
  init: 'Reload the page to try again.',
  run: 'Apply settings to start a new run.',
  fatal: 'Reload the page to start a new run.',
};

function withPeriod(message: string): string {
  return /[.!?]$/.test(message) ? message : `${message}.`;
}
