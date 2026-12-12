import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import {
  ColorType,
  createChart,
  IChartApi,
  ISeriesApi,
  LineData,
  LineSeries,
  Time,
  UTCTimestamp,
  WhitespaceData,
} from 'lightweight-charts';
import { TickerHistory, TickerPoint } from './ticker-history';

const timeOnly = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/** Reads a design token, so the chart matches the dark theme. */
function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function series(
  points: readonly TickerPoint[],
  pick: (p: TickerPoint) => number | null,
): (LineData | WhitespaceData)[] {
  return points.map((p) => {
    const time = p.time as UTCTimestamp;
    const cents = pick(p);
    return cents === null ? { time } : { time, value: cents / 100 };
  });
}

/** Experimental: live last-price and VWAP chart of one instrument. */
@Component({
  selector: 'app-ticker-chart',
  template: `
    <div class="legend">
      <span class="legend__item legend__item--price">Last price</span>
      <span class="legend__item legend__item--vwap">VWAP</span>
    </div>
    <div #host class="chart" role="img" [attr.aria-label]="'Price chart of ' + symbol()"></div>
  `,
  styles: `
    :host {
      display: block;
      padding: var(--space-16) var(--space-20);
    }
    .chart {
      height: 320px;
    }
    .legend {
      display: flex;
      gap: var(--space-16);
      margin-bottom: var(--space-8);
      font-size: var(--font-size-12);
      color: var(--color-text-secondary);
    }
    .legend__item::before {
      content: '';
      display: inline-block;
      width: 12px;
      height: 2px;
      margin-right: var(--space-6);
      vertical-align: middle;
    }
    .legend__item--price::before {
      background: var(--color-positive);
    }
    .legend__item--vwap::before {
      background: var(--color-accent);
      opacity: 0.6;
    }
  `,
})
export class TickerChart {
  /** Instrument to chart. */
  readonly symbol = input.required<string>();

  private readonly history = inject(TickerHistory);
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private chart: IChartApi | null = null;
  private price: ISeriesApi<'Line'> | null = null;
  private vwap: ISeriesApi<'Line'> | null = null;
  private shownSymbol: string | null = null;

  constructor() {
    afterNextRender(() => {
      const text = token('--color-text-secondary');
      const grid = token('--color-border-subtle');
      const border = token('--color-border');
      const chart = createChart(this.host().nativeElement, {
        autoSize: true,
        layout: {
          background: { type: ColorType.Solid, color: 'transparent' },
          textColor: text,
          fontFamily: token('--font-family'),
          fontSize: 11,
          attributionLogo: false,
        },
        grid: { vertLines: { color: grid }, horzLines: { color: grid } },
        rightPriceScale: { borderColor: border },
        timeScale: {
          borderColor: border,
          timeVisible: true,
          secondsVisible: true,
          tickMarkFormatter: (time: Time) => timeOnly.format(new Date((time as number) * 1000)),
        },
        localization: {
          timeFormatter: (time: Time) => timeOnly.format(new Date((time as number) * 1000)),
        },
        crosshair: { vertLine: { color: border }, horzLine: { color: border } },
      });
      this.vwap = chart.addSeries(LineSeries, {
        color: token('--color-accent'),
        lineWidth: 1,
        lineStyle: 2,
        priceLineVisible: false,
        lastValueVisible: true,
      });
      this.price = chart.addSeries(LineSeries, {
        color: token('--color-positive'),
        lineWidth: 2,
        priceLineVisible: true,
      });
      this.chart = chart;
      this.render();
    });

    effect(() => {
      this.symbol();
      this.history.version();
      this.render();
    });

    inject(DestroyRef).onDestroy(() => this.chart?.remove());
  }

  private render(): void {
    if (!this.chart || !this.price || !this.vwap) return;
    const symbol = this.symbol();
    const points = this.history.points(symbol);
    this.price.setData(series(points, (p) => p.lastPriceCents));
    this.vwap.setData(series(points, (p) => p.vwapCents));
    if (symbol !== this.shownSymbol) {
      this.shownSymbol = symbol;
      this.chart.timeScale().fitContent();
    }
  }
}
