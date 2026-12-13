import {
  Component,
  computed,
  contentChildren,
  output,
  Directive,
  inject,
  input,
  TemplateRef,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';

/** One column of a {@link Table}: its header and how to show a row's cell. */
export interface TableColumn<T> {
  /** Stable id; a `appTableCell` template with the same id replaces `value`. */
  readonly id: string;
  /** Header text. */
  readonly header: string;
  /** `end` right-aligns the column (`.table__num`), for numbers. Default `start`. */
  readonly align?: 'start' | 'end';
  /** Renders the cell as `<th scope="row">`, the label of its row. */
  readonly rowHeader?: boolean;
  /** Display text of the cell. */
  readonly value: (row: T) => string;
  /** Extra classes for the cell of a row, such as a `value-*` tone. */
  readonly cellClass?: (row: T) => string;
}

/** Context of an `appTableCell` template: the row, as `let-row`. */
export interface TableCellContext<T> {
  /** The row the cell belongs to. */
  readonly $implicit: T;
}

/**
 * Custom content for one column's cells:
 * `<ng-template appTableCell="columnId" [appTableCellRows]="rows" let-row>`.
 * `appTableCellRows` only types `row`; pass the same rows as the table.
 */
@Directive({ selector: 'ng-template[appTableCell]' })
export class TableCell<T> {
  /** Id of the column whose cells this template renders. */
  readonly columnId = input.required<string>({ alias: 'appTableCell' });
  /** The table's rows, used only to infer the type of `row`. */
  readonly appTableCellRows = input<readonly T[]>([]);
  /** The template itself. */
  readonly template = inject<TemplateRef<TableCellContext<T>>>(TemplateRef);

  /** Types `let-row` in the template as the row type. */
  // Angular's template type checker reads only this signature, so the
  // parameters are unused by design.
  /* eslint-disable @typescript-eslint/no-unused-vars */
  static ngTemplateContextGuard<T>(
    directive: TableCell<T>,
    context: unknown,
  ): context is TableCellContext<T> {
    /* eslint-enable @typescript-eslint/no-unused-vars */
    return true;
  }
}

/**
 * Data table over a native `<table class="table">`: headers from `columns`,
 * one body row per item of `rows`, and a full-width message while it is empty.
 * No sorting, paging or selection (ADR 0012).
 */
@Component({
  selector: 'app-table',
  imports: [NgTemplateOutlet],
  templateUrl: './table.html',
  host: { style: 'display: block' },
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
  `,
})
export class Table<T> {
  /** Columns, in display order. */
  readonly columns = input.required<readonly TableColumn<T>[]>();
  /** One body row per item. */
  readonly rows = input.required<readonly T[]>();
  /** Stable identity of a row, for `@for` tracking. */
  readonly trackBy = input.required<(row: T) => string | number>();
  /** Text of the single row shown while `rows` is empty. */
  readonly emptyMessage = input.required<string>();
  /** Accessible name of the table, visually hidden. */
  readonly caption = input<string>();
  /** Experimental: key of the selected row; rows become clickable when `rowSelect` is bound. */
  readonly selectedKey = input<string | number | null>(null);
  /** Experimental: emits the row the user clicked or activated with Enter/Space. */
  readonly rowSelect = output<T>();

  private readonly cellTemplates = contentChildren<TableCell<T>>(TableCell);
  /** Cell template per column id. */
  protected readonly templates = computed(
    () => new Map(this.cellTemplates().map((cell) => [cell.columnId(), cell.template])),
  );

  protected alignClass(column: TableColumn<T>): string {
    return column.align === 'end' ? 'table__num' : '';
  }

  protected cellClass(column: TableColumn<T>, row: T): string {
    return [this.alignClass(column), column.cellClass?.(row) ?? '']
      .filter((name) => name !== '')
      .join(' ');
  }
}
