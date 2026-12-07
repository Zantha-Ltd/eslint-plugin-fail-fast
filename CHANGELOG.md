# Changelog

## 4.0.0

### Breaking (new reports; consumers opt in by bumping their dependency range to ^4.0.0)

Kanban #7553. Exactly three things newly report:

1. `no-swallowing-catch`: a catch whose body is one or more logger-shaped calls (any logger, not just `console`) followed only by a counter, a flag on a local or `this`, `continue`, `break`, a bare `return` or `return null` / `return undefined` now fails with `loggedThenDroppedByLogger`, as the `console` version has since 2.0.0. Example: `catch (err) { logger.warn({ err }); continue }`. A log followed by a call, a throw, a returned value, a write to a non-local target, or any use of the error after the log still passes. A body that mixes `console` and another logger before the tail also reports as `loggedThenDroppedByLogger`.
2. `no-swallowing-catch`: a logger-shaped member reference passed as the rejection handler, `p.catch(console.error)`, `p.catch(logger.error)`, `p.then(ok, log.warn)`, now fails with `promiseOnlyLogged`. Logger recognition is the existing one (log, warn, info, debug, trace on any object; `.error` only on `console` or a "log"-named object; never a notifier). `p.catch(handleError)`, a bare identifier, and `p.catch(observer.error)` stay unreported.
3. `no-error-to-null`: TS wrappers (`as`, `satisfies`, `!`) on the returned node are unwrapped, so `return 'x' as const`, `return null!` and `.catch(() => 'x' as const)` fail like their unwrapped forms. A wrapped non-zero number (`return 1 as const`) is still an exit code and passes.

## 3.0.1

Patch: only removes false positives and fixes message text; nothing new is reported. Kanban #7553.

- `no-error-to-null`: `.then({ timeout: 1 }, fn)` (Cypress, an options object as the first argument) is no longer treated as having a rejection handler, matching `no-swallowing-catch`.
- `no-error-to-null`: a SCREAMING_CASE const initialised from a member expression (`const EXIT_FAILURE = codes.FAILURE`) and a destructured binding with a non-zero numeric default (`const { EXIT_FAILURE = 1 } = opts`) are exit codes and no longer reported, like imported and required constants.
- `no-swallowing-catch`: report messages name the logger by its last two segments (`log.error`, `logger.error`) instead of `....error` for `req.log.error`, `this.logger.error`, `ctx.log.error`.
- Tests: TS wrappers (`1 as const`, `-1 as const`, `satisfies`, `!`) around status constants are now covered with `@typescript-eslint/parser` (new devDependency).

## 3.0.0

### Breaking (new reports; consumers opt in by bumping their dependency range to ^3.0.0)

Nothing changes for a repo until it bumps its range and lockfile: CI runs the locked version. Kanban #7550.

- `no-swallowing-catch`: a try/catch block, a promise `.catch(fn)` handler, or the rejection callback of `.then(ok, fn)` whose body is only calls to a logger-shaped callee, optionally then a bare `return;`, now fails (`onlyLoggedByLogger`, `promiseOnlyLogged`). Logger-shaped: a bare name or member property log, warn, info, debug or trace on any object; `.error` only on `console` or on an object whose name has "log" at its start, after `_` or `$`, or at a camelCase boundary, as a whole word part (`logger.error`, `ctxLog.error`, `appLOG.error`, `d_log.error`; not `dialog`, `catalog`, `BLOG`, `CATALOG` or `loginForm`). Never logger-shaped: `this.error(...)`, a bare `error(...)`, other `.error` hand-offs (`observer.error(err)`, `controller.error(err)`), and user-visible notifiers (an object named toast, toaster, notify, notification, notifications, notifier, message or snackbar, case-insensitive, a leading `$` ignored, e.g. `toast.error(err.message)`). `console.*` inside a promise handler is now reported too. Removes the documented non-console-logger limitation.
- `no-error-to-null`: a logger call (same predicate as above) with the error no longer counts as surfacing it, so `d.warn(err); return null` is reported like `console.error(err); return null`. A notifier call or any non-logger use of the error still counts as surfacing.
- `no-error-to-null`: a catch, `.catch` or `.then(ok, fn)` rejection handler that returns a string or boolean literal, `0`, a plain template literal, or a constant identifier (SCREAMING_CASE or a const bound to a literal) now fails, as `return null` already did. A returned non-zero number or BigInt (`return 1`, `return 5n`, an exit code or failure status) and an imported SCREAMING_CASE constant (`import { EXIT_FAILURE }`) are not reported; `0` and `0n` are. A rethrow, a preceding non-logger use of the error, or a returned expression containing the error (`return answer('undecided', err.message)`) still passes.

## 2.0.0

### Breaking

- `no-swallowing-catch`: a catch that logs the error with `console.*` and then only bumps a counter (`n++`, `n += 1`), sets a flag on a variable or `this` (`ok = false`), or exits with `continue`, `break`, a bare `return` or `return null` / `return undefined` now fails with `loggedThenDropped`. Before 2.0.0 the rule flagged a logged error only when the log was the whole catch body, so any second statement let it pass. Several logging calls with nothing after them now fail with `onlyLogged` too. Unchanged: a log followed by a call (a recovery such as a redirect or sign-in), a throw, a return of a value, or a write to anything other than a local variable or `this` (for example `location.href`) passes. Kanban #3183.
