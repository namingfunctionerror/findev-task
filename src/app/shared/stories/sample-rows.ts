import { MetricsRow } from '../../core/metrics/metrics-aggregator';

/** Storybook only: one instrument row with every field set. */
export function sampleRow(overrides: Partial<MetricsRow> = {}): MetricsRow {
  return {
    symbol: 'ALFA',
    lastPriceCents: 10_200,
    spreadCents: 4,
    volume: 40,
    vwapCents: 10_150,
    imbalance: 0.2,
    bidCents: 10_198,
    askCents: 10_202,
    bidQty: 60,
    askQty: 40,
    lastTradeQty: 30,
    ...overrides,
  };
}

/** Storybook only: a row before the first trade or quote. */
export function emptyRow(symbol: string): MetricsRow {
  return {
    symbol,
    lastPriceCents: null,
    spreadCents: null,
    volume: 0,
    vwapCents: null,
    imbalance: null,
    bidCents: null,
    askCents: null,
    bidQty: 0,
    askQty: 0,
    lastTradeQty: null,
  };
}

/** Storybook only: a small market with rising, falling, flat and empty rows. */
export const SAMPLE_ROWS: readonly MetricsRow[] = [
  sampleRow(),
  sampleRow({
    symbol: 'BRAVO',
    lastPriceCents: 128_455,
    spreadCents: 12,
    volume: 10_206,
    vwapCents: 128_390.5,
    imbalance: -0.63,
  }),
  sampleRow({ symbol: 'CHARLIE', lastPriceCents: 5_000, volume: 7, imbalance: 0.001 }),
  emptyRow('DELTA'),
];
