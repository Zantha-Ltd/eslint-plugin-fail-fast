# Changelog

## Unreleased (not released: estate measurement first, kanban #7550)

### Breaking (new reports)

- `no-swallowing-catch`: a try/catch block or promise `.catch(fn)` handler whose body is only calls to a logger-shaped callee (bare name or member property log, warn, error, info, debug, trace, on any object), optionally then a bare `return;`, now fails (`onlyLoggedByLogger`, `promiseOnlyLogged`). `console.*` inside a promise `.catch` is now reported too. Removes the documented non-console-logger limitation.
- Both rules: a call on a user-visible notifier (an object named toast, notify, notification, message or snackbar, case-insensitive, e.g. `toast.error(err.message)`) is not a logger: it shows the error to the user.
- `no-error-to-null`: a logger call (any object, not only `console`) with the error no longer counts as surfacing it, so `d.warn(err); return null` is reported like `console.error(err); return null`. A returned call that carries the error (`return answer('undecided', err.message)`) stays allowed.
- `no-error-to-null`: a catch or `.catch` that returns a string, number or boolean literal, a plain template literal, or a constant identifier (SCREAMING_CASE or a const bound to a literal) now fails, as `return null` already did. A rethrow, a preceding non-console use of the error, or a returned expression containing the error still passes.

## 2.0.0

### Breaking

- `no-swallowing-catch`: a catch that logs the error with `console.*` and then only bumps a counter (`n++`, `n += 1`), sets a flag on a variable or `this` (`ok = false`), or exits with `continue`, `break`, a bare `return` or `return null` / `return undefined` now fails with `loggedThenDropped`. Before 2.0.0 the rule flagged a logged error only when the log was the whole catch body, so any second statement let it pass. Several logging calls with nothing after them now fail with `onlyLogged` too. Unchanged: a log followed by a call (a recovery such as a redirect or sign-in), a throw, a return of a value, or a write to anything other than a local variable or `this` (for example `location.href`) passes. Kanban #3183.
