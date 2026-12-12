# 0012. Styling: tokens and scoped CSS, no utility classes

- Status: Accepted
- Date: 2026-12-12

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
- The table is a native `<table class="table">` inside the market feature
  component.
- Reusable controls wrap native elements where possible (button as an
  attribute component on `<button>`, input as a class on `<input>`).

## Consequences
- One source of truth for values; changing the palette is one file.
- Layout CSS sits next to each component, which costs a few more lines per
  component than utilities would.
- The catalogue of tokens and components is in `docs/design-system.md`.
