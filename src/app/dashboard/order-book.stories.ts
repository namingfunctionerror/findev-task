import preview from '../../../.storybook/preview';
import { emptyRow, sampleRow } from '../shared/stories/sample-rows';
import { OrderBook } from './order-book';

const meta = preview.meta({
  title: 'Experimental/Order book',
  component: OrderBook,
  tags: ['autodocs'],
  args: { row: sampleRow() },
});

export const BidHeavy = meta.story();

export const AskHeavy = meta.story({
  args: { row: sampleRow({ bidQty: 15, askQty: 85, imbalance: -0.7 }) },
});

/** A last trade over 100 is flagged as a block trade. */
export const BlockTrade = meta.story({ args: { row: sampleRow({ lastTradeQty: 640 }) } });

export const NoData = meta.story({ args: { row: emptyRow('DELTA') } });
