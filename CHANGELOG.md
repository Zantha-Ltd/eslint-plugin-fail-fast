# Changelog

## 3.0.0

### Breaking (new reports; consumers opt in by bumping their dependency range to ^3.0.0)

Nothing changes for a repo until it bumps its range and lockfile: CI runs the locked version. Kanban #7550.

- `no-swallowing-catch`: a try/catch block, a promise `.catch(fn)` handler, or the rejection callback of `.then(ok, fn)` whose body is only calls to a logger-shaped callee, optionally then a bare `return;`, now fails (`onlyLoggedByLogger`, `promiseOnlyLogged`). Logger-shaped: a bare name or member property log, warn, info, debug or trace on any object; `.error` only on `console` or on an object whose name has "log" at its start, after `_` or `$`, or at a camelCase boundary, as a whole word part (`logger.error`, `ctxLog.error`, `appLOG.error`, `d_log.error`; not `dialog`, `catalog`, `BLOG`, `CATALOG` or `loginForm`). Never logger-shaped: `this.error(...)`, a bare `error(...)`, other `.error` hand-offs (`observer.error(err)`, `controller.error(err)`), and user-visible notifiers (an object named toast, toaster, notify, notification, notifications, notifier, message or snackbar, case-insensitive, a leading `$` ignored, e.g. `toast.error(err.message)`). `console.*` inside a promise handler is now reported too. Removes the documented non-console-logger limitation.
- `no-error-to-null`: a logger call (same predicate as above) with the error no longer counts as surfacing it, so `d.warn(err); return null` is reported like `console.error(err); return null`. A notifier call or any non-logger use of the error still counts as surfacing.
- `no-error-to-null`: a catch, `.catch` or `.then(ok, fn)` rejection handler that returns a string or boolean literal, `0`, a plain template literal, or a constant identifier (SCREAMING_CASE or a const bound to a literal) now fails, as `return null` already did. A returned non-zero number or BigInt (`return 1`, `return 5n`, an exit code or failure status) and an imported SCREAMING_CASE constant (`import { EXIT_FAILURE }`) are not reported; `0` and `0n` are. A rethrow, a preceding non-logger use of the error, or a returned expression containing the error (`return answer('undecided', err.message)`) still passes.

## 2.0.0

### Breaking

- `no-swallowing-catch`: a catch that logs the error with `console.*` and then only bumps a counter (`n++`, `n += 1`), sets a flag on a variable or `this` (`ok = false`), or exits with `continue`, `break`, a bare `return` or `return null` / `return undefined` now fails with `loggedThenDropped`. Before 2.0.0 the rule flagged a logged error only when the log was the whole catch body, so any second statement let it pass. Several logging calls with nothing after them now fail with `onlyLogged` too. Unchanged: a log followed by a call (a recovery such as a redirect or sign-in), a throw, a return of a value, or a write to anything other than a local variable or `this` (for example `location.href`) passes. Kanban #3183.
