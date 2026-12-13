# 0013. Settings form: a page-local draft, errors on blur or Apply, confirm in place

- Status: Accepted
- Date: 2026-12-13

## Context
Spec §2 asks for a validated form whose edits do not affect the producer
until Apply starts a new run. It leaves three things open: where the draft
lives, when validation errors appear, and what the page does after Apply. The
user chose each option below on 2026-12-13.

## Options

### Where the draft lives
1. **In the page.** (chosen) The draft is a signal in `SettingsPage`, filled
   from `ProducerService.settings()` each time the page opens. Unapplied edits
   are lost when the user leaves the page.
2. **In a root service.** Unapplied edits survive navigation. Needs a second
   store and a rule for when the draft differs from the running settings.

### When errors appear
1. **When a field is touched: after blur, and on every field when Apply is
   pressed.** (chosen) Apply stays enabled. With an invalid draft, Apply does
   not start a run; it marks every field touched, so every error shows. This
   is what Signal Forms' `submit()` does.
2. **On every keystroke.** Flags a half-typed value as an error.
3. **Apply disabled while the draft is invalid.** A disabled button gives no
   reason, and an untouched invalid field would show none either.

### What happens after Apply
1. **Stay on the page and confirm in the footer note.** (chosen) The note
   becomes "Applied. A new run has started." with a "Go to the dashboard"
   link, in a polite live region, until the next edit.
2. **Navigate to the dashboard.** Shows the effect at once, but leaves the
   page the user was working on.
3. **No feedback.** The run starts on the other page, so Apply looks like it
   did nothing.

## Decision
A page-local draft, errors once a field is touched or Apply is pressed with
Apply always enabled, and an in-place confirmation with a link to the
dashboard.

## Consequences
- The form always opens with what is running; there is no stale draft to
  explain.
- `NumberField` shows the error when `touched && invalid`; one error message
  per field, with the range in it.
- The settings page also shows an `init` or `fatal` producer error, because
  Apply cannot help until a reload (ADR 0011); a `run` error is left to the
  dashboard, since Apply is the fix. While the producer reports any error,
  the note does not confirm Apply.
- Tests: SET-07…SET-13, UI-39, UI-40, UI-42, UI-43, UI-45…UI-49, UI-52.

## Revision: Apply feedback after errors and invalid input (2026-12-13)
The full spec review before submission found two gaps. The user approved
these changes:
- **No Apply while a reload-only error is shown.** Before, Apply after an
  `init` or `fatal` error still started a run: the status became
  `Starting…`, the reload alert disappeared, and the polite note announced
  "Applied. A new run has started" until the Worker answered with the same
  error. Now the page sends nothing while that alert is shown, and the note
  reads "Apply is unavailable until the page is reloaded." The page checks
  this rather than `ProducerService`, because only the page decides which
  errors it shows as reload-only; the service still sends Apply after a
  Worker-reported error (RUN-46). A `run` error still lets Apply through,
  since a new run is the fix. Tests: UI-48, UI-49, UI-54…UI-57.
- **Focus on the first invalid field.** A blocked Apply showed the errors
  but left focus on the button, so keyboard and screen-reader users got no
  feedback (WCAG focus management). Now Signal Forms' `onInvalid` moves focus
  to the first invalid field with `focusBoundControl()`. Test: UI-53.
