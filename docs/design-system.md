# Design system

A small design system for the two screens of the app (Dashboard, Settings).
Desktop only (1280 px and wider), dark theme, monospace type.

- Tokens: [`src/styles/tokens.css`](../src/styles/tokens.css)
- Base styles: [`src/styles/base.css`](../src/styles/base.css)
- Why tokens + scoped CSS and no utility classes: [ADR 0012](decisions/0012-styling-approach.md)

Rule: components use tokens, never raw color or size values. Layout CSS lives
in each component's scoped styles. Exception: geometry that belongs to one
drawn shape stays in that component's CSS with a comment (the logo diamond's
side and margin, the spinner's stroke width and speed).

## Tokens

### Colors

| Token | Value | Used for |
|---|---|---|
| `--color-bg` | `#0E1011` | Page background, input background |
| `--color-surface` | `#121416` | App header, panels, secondary button |
| `--color-surface-hover` | `#17191A` | Table row hover |
| `--color-border` | `#2B2D2E` | Panel and app header borders |
| `--color-border-subtle` | `#1F2123` | Table row dividers, disabled control border |
| `--color-border-control` | `#303234` | Button and input borders |
| `--color-border-strong` | `#404243` | Spinner track |
| `--color-text` | `#FFFFFF` | Primary text, primary button fill |
| `--color-text-secondary` | `#8E9091` | Labels, hints, inactive nav, table headers, zero imbalance, unavailable `—` |
| `--color-text-muted` | `#6E7072` | Disabled text and icons only |
| `--color-accent` | `#D6E2E2` | Spinner arc, focus ring |
| `--color-positive` | `#81E9C8` | Imbalance > 0, Running dot |
| `--color-negative` | `#D26B87` | Imbalance < 0, Error dot, error text, invalid input border |

Contrast: `--color-text-muted` is below 4.5:1 on the background. Use it only
for disabled controls, which WCAG exempts. The unavailable value `—` carries
meaning (spec §1), so it uses `--color-text-secondary`, not the muted color
from the wireframe. Every other
text color passes AA on `--color-bg` and `--color-surface`.

### Typography

Font: JetBrains Mono, weights 400 and 500, everywhere (`--font-family`, with
system monospace fallbacks). Monospace digits keep numeric columns aligned.
The font files are not bundled yet; they will be self-hosted (woff2 in
`public/`, no npm dependency) together with the app shell. Until then the
system monospace fallback is used.

| Token | Size | Used for |
|---|---|---|
| `--font-size-11` | 11 px | Table headers, hints, field errors, notes |
| `--font-size-12` | 12 px | Buttons, labels, producer status, alert |
| `--font-size-13` | 13 px | Body, table cells, inputs, nav links |
| `--font-size-14` | 14 px | Panel title (500) |
| `--font-size-16` | 16 px | Logo (500) |

### Spacing

Named by pixels: `--space-6`, `-8`, `-10`, `-12`, `-16`, `-20`, `-32`.

| Value | Typical use |
|---|---|
| 6 | Label to input to hint |
| 8 | Icon to text, status dot to label |
| 10 | Input inner padding, logo to brand text |
| 12 | Button inner padding, nav link padding, form footer vertical padding |
| 16 | Panel padding, table cell padding, gaps between fields and header items |
| 20 | Page padding |
| 32 | Logo to nav |

### Radii and sizes

| Token | Value |
|---|---|
| `--radius-control` | 4 px (buttons, inputs) |
| `--radius-panel` | 6 px (panels) |
| `--size-button-height` | 30 px |
| `--size-input-height` | 32 px |
| `--size-input-width` | 200 px (number inputs in the settings form) |
| `--size-table-head-height` | 32 px |
| `--size-table-row-height` | 36 px |
| `--size-panel-header-height` | 48 px |
| `--size-app-header-height` | 52 px |
| `--size-content-max-width` | 1100 px |
| `--size-form-max-width` | 480 px (settings panel) |
| `--size-status-dot` | 6 px |
| `--size-icon` | 10 px |

Focus: `--focus-ring` (1 px `--color-accent`) with a 2 px offset on every
`:focus-visible` element.

## Components

Status column: **CSS** means a global class in `base.css`; **component**
means an Angular component, built together with the screens that use it.

| Component | Kind | Status |
|---|---|---|
| Table | Component `<app-table>` over native `<table class="table">` (ADR 0012) | `shared/table/`; styles in `base.css` |
| Input | CSS `.input` on native `<input>` | In `base.css` |
| Signed value | CSS `.value-*` | In `base.css` |
| Button | Component, `button[appButton]` | `shared/button/` |
| Panel | Component | `shared/panel/` |
| Form field | Component `app-number-field` | `shared/number-field/` |
| Producer status | Component | `dashboard/producer-status/` |
| App header + nav link | Part of the app shell | `app.ts` |
| Inline alert | Part of the panel | `shared/panel/` |
| Formatting | Pure functions, pipes as thin wrappers | `shared/formatting/` |

### Button
Attribute component on a native `<button>`, so `type`, `disabled`, focus and
keyboard work without extra code.

- Variants: `primary` (Apply, Resume): `--color-text` fill, `--color-bg` text
  and icon. `secondary` (Pause): `--color-surface` fill,
  `--color-border-control` border, `--color-text` text.
- Disabled (any variant): `--color-surface` fill, `--color-border-subtle`
  border, `--color-text-muted` text and icon.
- Height 30, padding 0 12, radius 4, 12 px / 500, optional 10 px icon with an
  8 px gap. Icons are `aria-hidden`; the label carries the meaning.

### Input
`.input` on a native `<input>`. Height 32, padding 0 10, radius 4, 13 px.

| State | Style |
|---|---|
| Default | `--color-bg` fill, `--color-border-control` border |
| Focus | `--color-text-secondary` border plus focus ring |
| Invalid (`aria-invalid="true"`) | `--color-negative` border |
| Disabled | `--color-border-subtle` border, `--color-text-muted` text |

### Form field
`app-number-field` in `shared/number-field/`: label, number input and one
message line, in a column with a 6 px gap.

- Label: 12 px, `--color-text`, linked with `for`/`id`.
- Message: 11 px. Shows the hint (`--color-text-secondary`, e.g.
  "Integer, 1–50") or, when invalid, the error (`--color-negative`) in its
  place. Linked with `aria-describedby`; the input gets `aria-invalid`.
- The error text is the message of the field's first validation error, so the
  form schema is its only source; the component has no `error` input.
- The error shows once the field is touched (left, or every field on Apply)
  and invalid (ADR 0013).

### Table
Every table uses `<app-table>` (`src/app/shared/table/`), which renders a
native `<table class="table">`. Header cells are `<th scope="col">`; a column
with `rowHeader` (the instrument) renders `<th scope="row">`.

```html
<app-table [columns]="columns" [rows]="rows()" [trackBy]="byId" emptyMessage="No data." />
```

- `columns: TableColumn<T>[]`: `id`, `header`, `value(row)` (display text),
  optional `align: 'end'` (adds `.table__num` to header and cells),
  `rowHeader`, and `cellClass(row)` for per-cell classes such as `value-*`.
- `rows`, `trackBy` (stable row identity), `emptyMessage` (one full-width
  muted row while `rows` is empty), optional `caption` (visually hidden).
- Custom cells: `<ng-template appTableCell="columnId" [appTableCellRows]="rows()" let-row>`
  as content replaces `value` for that column; `appTableCellRows` only types `row`.
- No sorting, paging or selection; add them to the component when a table
  needs them.

- Head row 32 px, 11 px `--color-text-secondary`, weight 400.
- Body rows 36 px, 13 px, 1 px `--color-border-subtle` divider (none after the
  last row), `--color-surface-hover` on hover.
- Cell padding 0 16. Numeric columns use `.table__num` (right aligned).
- Unavailable value: `—` with `.value-unavailable`.

### Signed value
For imbalance: `.value-positive` (> 0), `.value-negative` (< 0),
`.value-zero` (0), `.value-unavailable` (`—`). Color is never the only cue:
the sign (`+` / `−`) is always shown.

### Panel
Bordered container: `--color-surface` fill, 1 px `--color-border`, radius 6.

- Header: 48 px, padding 0 16, title 14 px / 500, a slot on the right for
  actions (gap 16), bottom border `--color-border`.
- Body: content or padding 16. Optional footer: padding 12 16, top border.

### Producer status
"Producer" label (`--color-text-secondary`), an indicator and the state name,
12 px, gaps 8. Announced with `aria-live="polite"`.

| State | Indicator |
|---|---|
| Starting… | 10 px spinner: track `--color-border-strong`, arc `--color-accent` |
| Running | 6 px dot, `--color-positive` |
| Paused | 6 px dot, `--color-text-secondary` |
| Error | 6 px dot, `--color-negative` |

### App header and nav link
52 px, `--color-surface`, bottom border `--color-border`, padding 0 20, logo
to nav 32. Logo: 16 px white diamond and "Findev **Test**" (Test in
`--color-text-secondary`, weight 400).

Nav link: 13 px, padding 0 12, full header height. Active: `--color-text`
with a 1 px `--color-text` bottom border and `aria-current="page"`.
Inactive: `--color-text-secondary`, `--color-text` on hover.

### Inline alert
A line under the panel header: padding 10 16, 12 px, `--color-negative`,
bottom border `--color-border`. No icon, no actions. Panel `error` renders it
with `role="alert"` (the producer stopped); Panel `warning` renders it inside
an always-present polite `role="status"` region (skipped batches, ADR 0008).

### Formatting
Pure functions (`formatPrice`, `formatVolume`, `formatImbalance`, `imbalanceTone`)
for column definitions; the `price`, `volume` and `imbalance` pipes wrap them
for templates. Display only; values stay integer cents everywhere else.

| Value | Format | Example |
|---|---|---|
| Price, spread, VWAP | `$` + grouped, 2 decimals | `$1,284.55` |
| Volume | Grouped integer | `10,206` |
| Imbalance | Signed, 2 decimals, real minus sign | `+0.20`, `−0.63`, `0.00` |
| Unavailable | Em dash | `—` |

## Not in scope
No toasts, modals, tooltips, light theme or responsive layouts: the spec does
not need them.
