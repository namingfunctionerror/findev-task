import { Component, input } from '@angular/core';

let nextId = 0;

/**
 * Bordered section with a header (heading + actions), an optional error line
 * and a body. Content marked `panelActions` goes to the right of the header.
 */
@Component({
  selector: 'app-panel',
  template: `
    <section class="panel" [attr.aria-labelledby]="headingId">
      <header class="panel__header">
        <h2 class="panel__heading" [id]="headingId">{{ heading() }}</h2>
        <div class="panel__actions"><ng-content select="[panelActions]" /></div>
      </header>
      @if (error(); as message) {
        <p class="panel__alert" role="alert">{{ message }}</p>
      }
      <div class="panel__body"><ng-content /></div>
    </section>
  `,
  styleUrl: './panel.css',
})
export class Panel {
  /** Panel heading text. */
  readonly heading = input.required<string>();
  /** Error shown under the header, or `null` for none. */
  readonly error = input<string | null>(null);

  protected readonly headingId = `panel-heading-${nextId++}`;
}
