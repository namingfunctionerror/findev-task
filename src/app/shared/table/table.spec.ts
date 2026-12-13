import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Table, TableCell, TableColumn } from './table';

interface Fruit {
  readonly id: number;
  readonly name: string;
  readonly price: number;
}

const COLUMNS: readonly TableColumn<Fruit>[] = [
  { id: 'name', header: 'Name', rowHeader: true, value: (fruit) => fruit.name },
  {
    id: 'price',
    header: 'Price',
    align: 'end',
    value: (fruit) => fruit.price.toFixed(2),
    cellClass: (fruit) => (fruit.price > 1 ? 'value-positive' : ''),
  },
];

@Component({
  imports: [Table, TableCell],
  template: `
    <app-table
      [columns]="columns"
      [rows]="rows()"
      [trackBy]="trackById"
      emptyMessage="Nothing yet."
      [caption]="caption()"
    >
      @if (customName()) {
        <ng-template appTableCell="name" [appTableCellRows]="rows()" let-fruit>
          <a href="#">{{ fruit.name }} #{{ fruit.id }}</a>
        </ng-template>
      }
    </app-table>
  `,
})
class Host {
  readonly columns = COLUMNS;
  readonly rows = signal<readonly Fruit[]>([
    { id: 1, name: 'Apple', price: 0.5 },
    { id: 2, name: 'Mango', price: 2.25 },
  ]);
  readonly caption = signal<string | undefined>(undefined);
  readonly customName = signal(false);
  readonly trackById = (fruit: Fruit) => fruit.id;
}

async function render(setup: (host: Host) => void = () => undefined) {
  const fixture = TestBed.createComponent(Host);
  setup(fixture.componentInstance);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const bodyRows = () => Array.from(root.querySelectorAll('tbody tr'));
  return { fixture, root, bodyRows };
}

function texts(cells: Iterable<Element>): string[] {
  return Array.from(cells).map((c) => c.textContent?.trim() ?? '');
}

describe('Table', () => {
  it('[UI-27] renders a native table with column headers and one row per item from each column value', async () => {
    const { root, bodyRows } = await render();

    const table = root.querySelector('table.table');
    expect(table).not.toBeNull();
    const headers = Array.from(table!.querySelectorAll('thead th'));
    expect(texts(headers)).toEqual(['Name', 'Price']);
    expect(headers.map((h) => h.getAttribute('scope'))).toEqual(['col', 'col']);
    expect(bodyRows().map((row) => texts(row.querySelectorAll('th, td')))).toEqual([
      ['Apple', '0.50'],
      ['Mango', '2.25'],
    ]);
  });

  it('[UI-28] right-aligns end-aligned columns in the header and the body', async () => {
    const { root, bodyRows } = await render();

    const headers = Array.from(root.querySelectorAll('thead th'));
    expect(headers.map((h) => h.classList.contains('table__num'))).toEqual([false, true]);
    const cells = bodyRows()[0].querySelectorAll('th, td');
    expect(cells[0].classList.contains('table__num')).toBe(false);
    expect(cells[1].classList.contains('table__num')).toBe(true);
  });

  it('[UI-29] renders the cell of a row-header column as a row header', async () => {
    const { bodyRows } = await render();

    const first = bodyRows()[0].firstElementChild;
    expect(first?.tagName).toBe('TH');
    expect(first?.getAttribute('scope')).toBe('row');
    expect(bodyRows()[0].lastElementChild?.tagName).toBe('TD');
  });

  it('[UI-30] adds the per-row classes of a column to its cell after the alignment class', async () => {
    const { bodyRows } = await render();

    const prices = bodyRows().map((row) => row.lastElementChild?.className);
    expect(prices).toEqual(['table__num', 'table__num value-positive']);
  });

  it('[UI-31] shows the empty message in one row spanning all columns while there are no rows', async () => {
    const { fixture, bodyRows } = await render((host) => host.rows.set([]));

    expect(bodyRows().length).toBe(1);
    const cell = bodyRows()[0].querySelector('td');
    expect(cell?.getAttribute('colspan')).toBe('2');
    expect(cell?.classList.contains('value-unavailable')).toBe(true);
    expect(cell?.textContent?.trim()).toBe('Nothing yet.');

    fixture.componentInstance.rows.set([{ id: 3, name: 'Kiwi', price: 1 }]);
    await fixture.whenStable();
    expect(texts(bodyRows()[0].querySelectorAll('th, td'))).toEqual(['Kiwi', '1.00']);
  });

  it('[UI-32] renders a cell template given for a column in place of its value, with the row as context', async () => {
    const { bodyRows } = await render((host) => host.customName.set(true));

    const links = bodyRows().map((row) => row.querySelector('th a')?.textContent?.trim());
    expect(links).toEqual(['Apple #1', 'Mango #2']);
    expect(texts(bodyRows()[0].querySelectorAll('td'))).toEqual(['0.50']);
  });

  it('[UI-33] renders the caption visually hidden, and no caption when none is given', async () => {
    const plain = await render();
    expect(plain.root.querySelector('caption')).toBeNull();

    TestBed.resetTestingModule();
    const captioned = await render((host) => host.caption.set('Fruit prices'));
    const caption = captioned.root.querySelector('table > caption');
    expect(caption?.textContent?.trim()).toBe('Fruit prices');
    expect(caption?.classList.contains('visually-hidden')).toBe(true);
  });
});
