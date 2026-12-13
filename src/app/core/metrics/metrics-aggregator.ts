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

/**
 * Metrics of one instrument at the time of a snapshot. `null` means
 * unavailable: no data yet, or a zero denominator.
 */
export interface MetricsRow {
  symbol: string;
  /** Price of the latest trade, in cents. */
  lastPriceCents: number | null;
  /** Latest `ask − bid`, in cents. */
  spreadCents: number | null;
  /** Sum of all trade quantities since the run started. */
  volume: number;
  /** `Σ(price × quantity) / Σ quantity`, in cents, not rounded. */
  vwapCents: number | null;
  /** Latest `(bidQty − askQty) / (bidQty + askQty)`, in −1..+1. */
  imbalance: number | null;
  /** Latest best bid, in cents. */
  bidCents: number | null;
  /** Latest best ask, in cents. */
  askCents: number | null;
  /** Latest quantity on the bid side. */
  bidQty: number;
  /** Latest quantity on the ask side. */
  askQty: number;
  /** Quantity of the latest trade, or `null` before the first one. */
  lastTradeQty: number | null;
}

/** Running state of one instrument; O(1) memory, no event history. */
interface InstrumentState {
  lastPriceCents: number | null;
  lastTradeQty: number | null;
  bidCents: number | null;
  askCents: number | null;
  bidQty: number;
  askQty: number;
  volume: number;
  /** `Σ priceCents × quantity`; exact while below 2^53 (ADR 0005). */
  notionalCents: number;
}

/**
 * Cumulative per-instrument metrics for one run (ADR 0005). Every trade in
 * every batch counts towards volume and VWAP; spread and imbalance use the
 * latest quote. A new run gets a new aggregator.
 */
export class MetricsAggregator {
  private readonly state: InstrumentState[];

  /** @param symbols one symbol per instrument index, in index order. */
  constructor(private readonly symbols: readonly string[]) {
    this.state = symbols.map(() => ({
      lastPriceCents: null,
      lastTradeQty: null,
      bidCents: null,
      askCents: null,
      bidQty: 0,
      askQty: 0,
      volume: 0,
      notionalCents: 0,
    }));
  }

  /**
   * Applies a batch in the generator's flat layout (`UPDATE_STRIDE` ints per
   * update). The whole batch is validated first: on an error it throws and
   * nothing is applied.
   */
  applyBatch(updates: Int32Array): void {
    this.validate(updates);
    for (let base = 0; base < updates.length; base += UPDATE_STRIDE) {
      const s = this.state[updates[base + INSTRUMENT]];
      const price = updates[base + PRICE_CENTS];
      const qty = updates[base + TRADE_QTY];
      s.lastPriceCents = price;
      s.lastTradeQty = qty;
      s.volume += qty;
      s.notionalCents += price * qty;
      s.bidCents = updates[base + BID_CENTS];
      s.askCents = updates[base + ASK_CENTS];
      s.bidQty = updates[base + BID_QTY];
      s.askQty = updates[base + ASK_QTY];
    }
  }

  /** Throws if the batch does not match the layout or the instrument count. */
  private validate(updates: Int32Array): void {
    if (updates.length % UPDATE_STRIDE !== 0) {
      throw new Error(
        `Batch length ${updates.length} is not a multiple of ${UPDATE_STRIDE} ints per update`,
      );
    }
    const last = this.state.length - 1;
    for (let base = 0; base < updates.length; base += UPDATE_STRIDE) {
      const index = updates[base + INSTRUMENT];
      if (index < 0 || index > last) {
        throw new Error(
          `Update ${base / UPDATE_STRIDE} has instrument index ${index}; expected 0..${last}`,
        );
      }
    }
  }

  /** Derives one row per instrument, in index order. */
  snapshot(): MetricsRow[] {
    return this.state.map((s, i) => {
      const bookQty = s.bidQty + s.askQty;
      return {
        symbol: this.symbols[i],
        lastPriceCents: s.lastPriceCents,
        spreadCents: s.bidCents === null || s.askCents === null ? null : s.askCents - s.bidCents,
        volume: s.volume,
        vwapCents: s.volume === 0 ? null : s.notionalCents / s.volume,
        imbalance: bookQty === 0 ? null : (s.bidQty - s.askQty) / bookQty,
        bidCents: s.bidCents,
        askCents: s.askCents,
        bidQty: s.bidQty,
        askQty: s.askQty,
        lastTradeQty: s.lastTradeQty,
      };
    });
  }
}
