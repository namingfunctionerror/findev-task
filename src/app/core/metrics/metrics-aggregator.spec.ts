import {
  ASK_CENTS,
  ASK_QTY,
  BID_CENTS,
  BID_QTY,
  INSTRUMENT,
  PRICE_CENTS,
  TRADE_QTY,
  UPDATE_STRIDE,
} from '../market-update';
import { MetricsAggregator, MetricsRow } from './metrics-aggregator';

interface Update {
  instrument: number;
  priceCents: number;
  tradeQty: number;
  bidCents: number;
  askCents: number;
  bidQty: number;
  askQty: number;
}

/** Encodes updates in the generator's flat layout. */
function batch(...updates: Update[]): Int32Array {
  const out = new Int32Array(updates.length * UPDATE_STRIDE);
  updates.forEach((u, i) => {
    const base = i * UPDATE_STRIDE;
    out[base + INSTRUMENT] = u.instrument;
    out[base + PRICE_CENTS] = u.priceCents;
    out[base + TRADE_QTY] = u.tradeQty;
    out[base + BID_CENTS] = u.bidCents;
    out[base + ASK_CENTS] = u.askCents;
    out[base + BID_QTY] = u.bidQty;
    out[base + ASK_QTY] = u.askQty;
  });
  return out;
}

/** An update with a valid default quote; override only what a test needs. */
function update(overrides: Partial<Update> = {}): Update {
  return {
    instrument: 0,
    priceCents: 10_000,
    tradeQty: 1,
    bidCents: 9_999,
    askCents: 10_000,
    bidQty: 100,
    askQty: 100,
    ...overrides,
  };
}

const EMPTY: Omit<MetricsRow, 'symbol'> = {
  lastPriceCents: null,
  spreadCents: null,
  volume: 0,
  vwapCents: null,
  imbalance: null,
};

describe('MetricsAggregator', () => {
  it('[MET-01] computes the worked example from the spec', () => {
    const metrics = new MetricsAggregator(['ALFA']);

    metrics.applyBatch(
      batch(
        update({ priceCents: 10_000, tradeQty: 10, bidCents: 9_996, askCents: 10_000 }),
        update({
          priceCents: 10_200,
          tradeQty: 30,
          bidCents: 10_196,
          askCents: 10_200,
          bidQty: 600,
          askQty: 400,
        }),
      ),
    );

    expect(metrics.snapshot()).toEqual([
      {
        symbol: 'ALFA',
        lastPriceCents: 10_200,
        spreadCents: 4,
        volume: 40,
        vwapCents: 10_150,
        imbalance: 0.2,
      },
    ]);
  });

  it('[MET-02] shows unavailable values and zero volume before any data', () => {
    const metrics = new MetricsAggregator(['ALFA', 'BETA']);

    expect(metrics.snapshot()).toEqual([
      { symbol: 'ALFA', ...EMPTY },
      { symbol: 'BETA', ...EMPTY },
    ]);
  });
});
