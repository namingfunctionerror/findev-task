# 0012. Styling: tokens and scoped CSS, no utility classes

- Status: Accepted
- Date: 2026-12-12; table structure revised 2026-12-13 (see below)

## Context
The UI is two desktop screens (Dashboard, Settings) with about six reusable
pieces: button, input, table, panel, form field, producer status. The user
chose no UI library and our own CSS (2026-12-12), and picked the options
below after a discussion. We need one place for colors, spacing and
sizes, and a way to keep the components consistent.

## Options
1. **Design tokens as CSS custom properties + scoped component CSS.**
   Global CSS only for document defaults and native elements styled by class
   (`.table`, `.input`). (chosen)
2. **Own utility-class set** (`.flex`, `.mb-8`, `.p-16`, …) used in templates.
   Fast to lay out, but duplicates the spacing tokens in class names, gives
   two places to put a style, and is extra code to document and maintain.
   Angular already scopes component styles, so the main win of utilities
   (no leaking class names) is not needed.
3. **Tailwind.** Better than a home-made utility set, but a dependency and a
   build step for two screens, and against the user's choice of own CSS.

Table structure, considered separately:
- **Global classes on a native `<table>`** (chosen). Only one table exists; its
  look is what repeats, not its logic. Native table semantics stay intact.
- Generic `<app-table [columns] [rows]>`: abstraction for a single use.
- Nested row/cell components: Angular host elements break table markup unless
  every component uses attribute selectors (`tr[app-row]`).

## Decision
- Tokens live in `src/styles/tokens.css`, base styles in `src/styles/base.css`,
  both imported by `src/styles.css`. Components use tokens, never raw values.
- No utility classes. The only global helpers are `.visually-hidden` and the
  `value-*` color classes for signed numbers.
- ~~The table is a native `<table class="table">` inside the market feature
  component.~~ Superseded on 2026-12-13, see "Revision: generic table".
- Reusable controls wrap native elements where possible (button as an
  attribute component on `<button>`, input as a class on `<input>`).

## Consequences
- One source of truth for values; changing the palette is one file.
- Layout CSS sits next to each component, which costs a few more lines per
  component than utilities would.
- The catalogue of tokens and components is in `docs/design-system.md`.

## Revision: generic table (2026-12-13)

### Context
The user wants every table in the project built with one component, as a
best practice: simple now, but ready for more tables (for example a run
history or an instrument list). The earlier choice above ("global classes on
a native `<table>`") rejected a generic component as an abstraction for a
single use; the user changed that decision on 2026-12-13.

### Options
1. Keep the native `<table class="table">` written by hand in each page.
   Least code, but each new table repeats the header, the `scope`s, the
   alignment classes and the empty row.
2. **Generic `<app-table>` driven by column definitions** that renders a
   native `<table class="table">` inside (chosen). Column `value` functions
   give the text; an `appTableCell` template can replace a column's cells.
3. Nested row/cell components: rejected as before, host elements break
   table markup.

### Decision
- `shared/table/` holds `Table<T>` (`columns`, `rows`, `trackBy`,
  `emptyMessage`, `caption`) and the `appTableCell` directive.
- It still renders `<table class="table">`, `th scope="col"`,
  `th scope="row"` for the row-header column and `.table__num` for
  end-aligned columns, so the global table styles are unchanged.
- Sorting, pagination and selection are intentionally out of scope until a
  table needs them.
- Formatting moved into pure functions (`formatPrice`, `formatVolume`,
  `formatImbalance`) that column definitions call; the pipes wrap them.

### Consequences
- A new table is a list of columns plus one element in the template.
- Cell text comes from functions, so per-cell classes (tones, unavailable
  `—`) go through `cellClass` instead of template bindings.
- One more shared component to maintain and test (UI-27…UI-33).

### Empty table
§1 asks for unavailable values and zero volume before any data. The Worker
posts a snapshot with every instrument at `—` and volume 0 right after each
Apply (RUN-01, UI-17), so that state is shown per instrument. Before that
first snapshot (Wasm still loading, or just after Apply cleared the rows),
the instrument symbols are not known on the main thread, because they come
from the generator. The table then shows one full-width row ("Waiting for
data…", or "No data." after an error) instead of guessing rows (UI-24).
