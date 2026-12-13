import preview from '../../../../.storybook/preview';
import { fn } from 'storybook/test';
import { MetricsRow } from '../../core/metrics/metrics-aggregator';
import {
  formatImbalance,
  formatPrice,
  formatVolume,
  imbalanceTone,
} from '../formatting/formatting';
import { SAMPLE_ROWS } from '../stories/sample-rows';
import { Table, TableCell, TableColumn } from './table';

const COLUMNS: readonly TableColumn<MetricsRow>[] = [
  { id: 'symbol', header: 'Symbol', rowHeader: true, value: (r) => r.symbol },
  { id: 'last', header: 'Last', align: 'end', value: (r) => formatPrice(r.lastPriceCents) },
  { id: 'spread', header: 'Spread', align: 'end', value: (r) => formatPrice(r.spreadCents) },
  { id: 'volume', header: 'Volume', align: 'end', value: (r) => formatVolume(r.volume) },
  { id: 'vwap', header: 'VWAP', align: 'end', value: (r) => formatPrice(r.vwapCents) },
  {
    id: 'imbalance',
    header: 'Imbalance',
    align: 'end',
    value: (r) => formatImbalance(r.imbalance),
    cellClass: (r) => `value-${imbalanceTone(r.imbalance)}`,
  },
];

/** `Table` is generic; Storybook needs the row type fixed. */
const MetricsTable: typeof Table<MetricsRow> = Table;

const meta = preview.meta({
  title: 'Design system/Table',
  component: MetricsTable,
  tags: ['autodocs'],
  args: {
    columns: COLUMNS,
    rows: SAMPLE_ROWS,
    trackBy: (row: MetricsRow) => row.symbol,
    emptyMessage: 'No data yet. Apply settings to start.',
    caption: 'Market metrics',
    selectedKey: null,
    rowSelect: fn(),
  },
  argTypes: {
    columns: { control: false },
    trackBy: { control: false },
    selectedKey: { control: 'select', options: [null, ...SAMPLE_ROWS.map((r) => r.symbol)] },
  },
});

export const Market = meta.story();

export const Empty = meta.story({ args: { rows: [] } });

export const SelectedRow = meta.story({ args: { selectedKey: 'BRAVO' } });

/** A `ng-template appTableCell` replaces the text of one column. */
export const CustomCell = meta.story({
  render: (args) => ({
    props: args,
    moduleMetadata: { imports: [TableCell] },
    template: `
      <app-table
        [columns]="columns"
        [rows]="rows"
        [trackBy]="trackBy"
        [emptyMessage]="emptyMessage"
        [caption]="caption"
        [selectedKey]="selectedKey"
        (rowSelect)="rowSelect($event)"
      >
        <ng-template appTableCell="symbol" [appTableCellRows]="rows" let-row>
          <strong>{{ row.symbol }}</strong>
          @if (row.volume === 0) { <small class="value-unavailable"> idle</small> }
        </ng-template>
      </app-table>
    `,
  }),
});
