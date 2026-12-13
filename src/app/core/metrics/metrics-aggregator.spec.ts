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
  bidCents: null,
  askCents: null,
  bidQty: 0,
  askQty: 0,
  lastTradeQty: null,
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
        bidCents: 10_196,
        askCents: 10_200,
        bidQty: 600,
        askQty: 400,
        lastTradeQty: 30,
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

  it('[MET-03] shows an unavailable imbalance when both book quantities are zero', () => {
    const metrics = new MetricsAggregator(['ALFA']);

    metrics.applyBatch(batch(update({ bidCents: 9_998, askCents: 10_000, bidQty: 0, askQty: 0 })));

    const [row] = metrics.snapshot();
    expect(row.imbalance).toBeNull();
    expect(row.spreadCents).toBe(2);
    expect(row.lastPriceCents).toBe(10_000);
  });

  it('[MET-11] gives an imbalance of -1 or +1 when one side of the book is empty', () => {
    const metrics = new MetricsAggregator(['ALFA', 'BETA']);

    metrics.applyBatch(
      batch(
        update({ instrument: 0, bidQty: 0, askQty: 250 }),
        update({ instrument: 1, bidQty: 250, askQty: 0 }),
      ),
    );

    const [alfa, beta] = metrics.snapshot();
    expect(alfa.imbalance).toBe(-1);
    expect(beta.imbalance).toBe(1);
  });

  it('[MET-04] keeps the metrics of each instrument separate', () => {
    const metrics = new MetricsAggregator(['ALFA', 'BETA', 'GAMA']);

    metrics.applyBatch(
      batch(
        update({ instrument: 0, priceCents: 1_000, tradeQty: 2, bidCents: 999, askCents: 1_001 }),
        update({ instrument: 2, priceCents: 5_000, tradeQty: 7, bidCents: 4_990, askCents: 5_000 }),
        update({ instrument: 0, priceCents: 1_001, tradeQty: 1, bidQty: 30, askQty: 10 }),
      ),
    );

    const [alfa, beta, gama] = metrics.snapshot();
    expect(alfa.lastPriceCents).toBe(1_001);
    expect(alfa.volume).toBe(3);
    expect(alfa.vwapCents).toBeCloseTo((1_000 * 2 + 1_001 * 1) / 3, 9);
    expect(alfa.imbalance).toBe(0.5);
    expect(beta).toEqual({ symbol: 'BETA', ...EMPTY });
    expect(gama).toEqual({
      symbol: 'GAMA',
      lastPriceCents: 5_000,
      spreadCents: 10,
      volume: 7,
      vwapCents: 5_000,
      imbalance: 0,
      bidCents: 4_990,
      askCents: 5_000,
      bidQty: 100,
      askQty: 100,
      lastTradeQty: 7,
    });
  });

  it('[MET-05] takes spread and imbalance from the latest update and never counts book quantities as volume', () => {
    const metrics = new MetricsAggregator(['ALFA']);

    metrics.applyBatch(
      batch(
        update({ tradeQty: 2, bidCents: 9_990, askCents: 10_010, bidQty: 5_000, askQty: 0 }),
        update({ tradeQty: 3, bidCents: 10_000, askCents: 10_002, bidQty: 300, askQty: 100 }),
      ),
    );

    const [row] = metrics.snapshot();
    expect(row.spreadCents).toBe(2);
    expect(row.imbalance).toBe(0.5);
    expect(row.volume).toBe(5);
  });

  it('[MET-06] accumulates volume and VWAP over several batches', () => {
    const metrics = new MetricsAggregator(['ALFA']);

    metrics.applyBatch(batch(update({ priceCents: 100, tradeQty: 1 })));
    metrics.applyBatch(batch(update({ priceCents: 200, tradeQty: 2 })));
    metrics.applyBatch(batch(update({ priceCents: 300, tradeQty: 3 })));

    const [row] = metrics.snapshot();
    expect(row.volume).toBe(6);
    expect(row.vwapCents).toBeCloseTo((100 * 1 + 200 * 2 + 300 * 3) / 6, 9);
    expect(row.lastPriceCents).toBe(300);
  });

  it('[MET-07] keeps volume and VWAP exact when the sums exceed the int32 range', () => {
    const metrics = new MetricsAggregator(['ALFA']);
    const trades = Array.from({ length: 1_000 }, (_, i) =>
      update({ priceCents: i % 2 === 0 ? 1_000_000_001 : 999_999_999, tradeQty: 1_000 }),
    );

    for (let i = 0; i < 3; i++) metrics.applyBatch(batch(...trades));

    const [row] = metrics.snapshot();
    expect(row.volume).toBe(3_000_000);
    expect(row.vwapCents).toBe(1_000_000_000);
  });

  it('[MET-08] rejects a batch whose length is not a multiple of the stride and changes nothing', () => {
    const metrics = new MetricsAggregator(['ALFA']);
    metrics.applyBatch(batch(update({ priceCents: 10_000, tradeQty: 5 })));
    const before = metrics.snapshot();
    const valid = batch(update({ priceCents: 20_000, tradeQty: 1 }));
    const truncated = new Int32Array(valid.length + UPDATE_STRIDE - 1);
    truncated.set(valid);

    expect(() => metrics.applyBatch(truncated)).toThrow(
      'Batch length 13 is not a multiple of 7 ints per update',
    );
    expect(metrics.snapshot()).toEqual(before);
  });

  it('[MET-09] rejects an instrument index past the last instrument and applies none of the batch', () => {
    const metrics = new MetricsAggregator(['ALFA', 'BETA']);
    metrics.applyBatch(batch(update({ instrument: 1, priceCents: 10_000, tradeQty: 5 })));
    const before = metrics.snapshot();

    expect(() =>
      metrics.applyBatch(
        batch(
          update({ instrument: 0, priceCents: 20_000, tradeQty: 1 }),
          update({ instrument: 1, priceCents: 30_000, tradeQty: 1 }),
          update({ instrument: 2 }),
        ),
      ),
    ).toThrow('Update 2 has instrument index 2; expected 0..1');
    expect(metrics.snapshot()).toEqual(before);
  });

  it('[MET-10] rejects a negative instrument index', () => {
    const metrics = new MetricsAggregator(['ALFA']);

    expect(() => metrics.applyBatch(batch(update({ instrument: -1 })))).toThrow(
      'Update 0 has instrument index -1; expected 0..0',
    );
    expect(metrics.snapshot()).toEqual([{ symbol: 'ALFA', ...EMPTY }]);
  });
});
