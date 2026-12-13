import { Component, computed, input } from '@angular/core';
import { MetricsRow } from '../core/metrics/metrics-aggregator';
import {
  imbalanceTone,
  ImbalancePipe,
  PricePipe,
  VolumePipe,
} from '../shared/formatting/formatting';

/** Mirrors MAX_TRADE_QUANTITY in generator/src/market.rs. */
const MAX_REGULAR_TRADE_QUANTITY = 100;

/**
 * Experimental: top of the book (best bid and ask) of one instrument, with
 * depth bars scaled to the larger side and a bid/ask imbalance gauge.
 * The generator emits only the best level, so the book has one row a side.
 */
@Component({
  selector: 'app-order-book',
  imports: [PricePipe, VolumePipe, ImbalancePipe],
  templateUrl: './order-book.html',
  styleUrl: './order-book.css',
})
export class OrderBook {
  /** Latest snapshot row of the instrument. */
  readonly row = input.required<MetricsRow>();

  private readonly maxQty = computed(() => Math.max(this.row().bidQty, this.row().askQty, 1));
  protected readonly bidWidth = computed(() => (this.row().bidQty / this.maxQty()) * 100);
  protected readonly askWidth = computed(() => (this.row().askQty / this.maxQty()) * 100);
  protected readonly midCents = computed(() => {
    const { bidCents, askCents } = this.row();
    return bidCents === null || askCents === null ? null : (bidCents + askCents) / 2;
  });
  /** Bid share of the book, 0–100; 50 when the book is empty. */
  protected readonly bidShare = computed(() => {
    const imbalance = this.row().imbalance;
    return imbalance === null ? 50 : ((imbalance + 1) / 2) * 100;
  });
  protected readonly tone = computed(() => imbalanceTone(this.row().imbalance));
  /**
   * Whether the latest trade is a block trade. The generator does not flag
   * blocks, so this infers it from the size: a regular trade is at most
   * MAX_TRADE_QUANTITY (100, generator/src/market.rs), a block is 10× that
   * range. Blocks of 100 or less look regular and are missed.
   */
  protected readonly blockTrade = computed(() => {
    const qty = this.row().lastTradeQty;
    return qty === null ? null : qty > MAX_REGULAR_TRADE_QUANTITY;
  });
}
