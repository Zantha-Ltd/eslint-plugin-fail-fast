/**
 * no-swallowing-catch
 *
 * Flags catch blocks that silently swallow errors — the most common fail-fast
 * violation. Six sub-cases:
 *
 *   1. `catch { ... }`                    — no err binding at all
 *   2. `catch (err) { }`                  — empty body
 *   3. `catch (err) { ... }`              — err never referenced inside body
 *   4. `catch (err) { console.x(err) }`   — err only logged, never surfaced
 *   5. `catch (err) { console.x(err); n++ }` — logged, then only a counter or flag,
 *      `continue`, `break`, or a bare `return` / `return null|undefined` (2.0.0)
 *   6. `catch (err) { d.log(err) }`       — the body is ONLY calls to a logger-shaped
 *      callee, optionally followed by a bare `return;`, whatever the logger object is
 *      called. Logger-shaped = a bare identifier or a member property named log, warn,
 *      info, debug or trace on any object (`log(x)`, `d.warn(x)`, `this.log(x)`), or
 *      `.error` only on `console` or on an object whose name has "log" as a whole word part
 *      (at the start, after `_` or `$`, or at a camelCase boundary; not dialog, blog)
 *      (`logger.error(x)`, `ctx.log.error(x)`); never `this.error(x)`, a bare `error(x)`
 *      or `observer.error(x)` (hand-offs), and never a user-visible notifier (toast,
 *      notify, notification(s), notifier, message, snackbar, toaster). Applies to try/catch AND to a promise
 *      `.catch(fn)` callback or the second argument of `.then(ok, fn)` (arrow or
 *      function expression).
 *      Not reported: a call to a non-logger (`reject(err)`, `next(err)`,
 *      `handler(err)`), a rethrow, or any statement that is not a logger call.
 *
 * An intentional swallow must be annotated with an inline disable comment
 * that includes a justification (enforced separately by eslint-comments).
 *
 *   // eslint-disable-next-line @zantha-ltd/fail-fast/no-swallowing-catch -- ENOENT means file absent, expected
 *   catch { return null }
 *
 * If the justification reads like an explanation of what went wrong rather
 * than why swallowing is correct, that is a code smell — see the skill's
 * "explanatory-comment-is-a-tell" anti-pattern row.
 */

const { describeLoggerCallee, isConsoleCall, isLoggerCall, isLoggerMember, statementReferencesName } = require('../utils')

/** The printable name of a member reference (`console.error`, `ctx.log.warn`). */
function describeMember(member) {
  const object = member.object
  const left = object.type === 'Identifier' ? object.name
    : object.type === 'ThisExpression' ? 'this'
      : object.type === 'MemberExpression' && !object.computed && object.property.type === 'Identifier' ? object.property.name
        : '...'
  return `${left}.${member.property.name}`
}

/** A bare `return;` (no argument): the only exit allowed after logger calls. */
function isBareReturn(stmt) {
  return stmt.type === 'ReturnStatement' && !stmt.argument
}

/**
 * The logger calls of a body that is ONLY logger-call statements, optionally
 * ending in a bare `return;`. Returns null for any other body (including an
 * empty one, which has its own message).
 */
function loggerOnlyCalls(statements) {
  const calls = []
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i]
    if (i === statements.length - 1 && i > 0 && isBareReturn(stmt)) break
    if (stmt.type !== 'ExpressionStatement' || !isLoggerCall(stmt.expression)) return null
    calls.push(stmt.expression)
  }
  return calls.length === 0 ? null : calls
}

function isNothingValue(arg) {
  if (!arg) return true
  if (arg.type === 'Literal' && arg.value === null) return true
  if (arg.type === 'Identifier' && arg.name === 'undefined') return true
  if (arg.type === 'UnaryExpression' && arg.operator === 'void') return true
  return false
}

function isFlagValue(node) {
  if (!node) return false
  if (node.type === 'Literal') return true
  if (node.type === 'Identifier' && node.name === 'undefined') return true
  if (node.type === 'UnaryExpression' && node.argument && node.argument.type === 'Literal') return true
  return false
}

/** A counter or flag lives in a variable or on `this`; a write to anything else (location.href, a store) is a real act. */
function isLocalTarget(node) {
  if (!node) return false
  if (node.type === 'Identifier') return true
  return node.type === 'MemberExpression' && node.object.type === 'ThisExpression'
}

/** A statement after the log that does nothing with the failure: a counter, a flag, continue, break, or a bare return. */
function dropsTheError(stmt, errName) {
  if (statementReferencesName(stmt, errName)) return false
  if (stmt.type === 'ContinueStatement' || stmt.type === 'BreakStatement') return true
  if (stmt.type === 'ReturnStatement') return isNothingValue(stmt.argument)
  if (stmt.type !== 'ExpressionStatement') return false
  const e = stmt.expression
  if (e.type === 'UpdateExpression') return isLocalTarget(e.argument)
  if (e.type === 'AssignmentExpression') return isLocalTarget(e.left) && isFlagValue(e.right)
  return false
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow catch blocks that silently swallow errors (fail-fast principle).',
      category: 'Possible Errors',
    },
    schema: [],
    messages: {
      noErrBinding:
        'catch clause has no err binding. If a comment explains why, that is a "tell" — restructure or bind err and surface it. See fail-fast-coding skill.',
      emptyBody:
        'Empty catch body silently swallows the error. Rethrow with context, or remove the try/catch.',
      errUnused:
        'Caught error "{{name}}" is never referenced — equivalent to an empty catch. Surface or rethrow it.',
      onlyLogged:
        'Caught error is only logged to console, never surfaced. console.{{method}}(err) is invisible to the user.',
      loggedThenDropped:
        'Caught error is logged with console.{{method}} and then dropped: a counter, a flag, continue, break or a bare return after a log still swallows it. Rethrow, return something the caller must handle, or call a real recovery path.',
      onlyLoggedByLogger:
        'Caught error is only passed to a logger ({{callee}}), never surfaced: a catch whose body is just logger calls (log, warn, info, debug, trace on any object; error only on console or an object whose name has "log" as a whole word part), optionally then a bare return, swallows the error whatever the logger is called. Rethrow, return something the caller must handle, or call a real recovery path.',
      loggedThenDroppedByLogger:
        'Caught error is passed to a logger ({{callee}}) and then dropped: a counter, a flag, continue, break or a bare return after a log still swallows it. Rethrow, return something the caller must handle, or call a real recovery path.',
      promiseOnlyLogged:
        'Promise rejection handler (.catch or .then(ok, fn)) only passes the error to a logger ({{callee}}), never surfaced: the rejection is swallowed whatever the logger is called. Rethrow, return something the caller must handle, or let the rejection propagate.',
    },
  },

  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.computed) return
        if (callee.property.type !== 'Identifier') return
        // `.catch(fn)` and the rejection callback of `.then(ok, onErr)` are the same handler.
        const method = callee.property.name
        if (method !== 'catch' && method !== 'then') return
        const handler = node.arguments[method === 'catch' ? 0 : 1]
        if (!handler) return
        // Cypress `.then({ timeout: 1 }, fn)`: the first argument is options, so `fn` is the success callback.
        if (method === 'then' && node.arguments[0].type === 'ObjectExpression') return
        // A logger passed by reference as the handler: `p.catch(console.error)`, `p.then(ok, log.warn)`.
        if (isLoggerMember(handler)) {
          context.report({ node: handler, messageId: 'promiseOnlyLogged', data: { callee: describeMember(handler) } })
          return
        }
        if (handler.type !== 'ArrowFunctionExpression' && handler.type !== 'FunctionExpression') return
        const param = handler.params[0]
        if (param && param.type === 'Identifier' && param.name.startsWith('_')) return

        const calls = handler.body.type === 'BlockStatement'
          ? loggerOnlyCalls(handler.body.body)
          : (isLoggerCall(handler.body) ? [handler.body] : null)
        if (!calls) return
        context.report({ node: handler, messageId: 'promiseOnlyLogged', data: { callee: describeLoggerCallee(calls[0]) } })
      },

      CatchClause(node) {
        const body = node.body.body
        const param = node.param

        if (!param) {
          context.report({ node, messageId: 'noErrBinding' })
          return
        }

        if (param.type !== 'Identifier') return

        if (param.name.startsWith('_')) return

        if (body.length === 0) {
          context.report({ node, messageId: 'emptyBody' })
          return
        }

        const anyRef = body.some(stmt => statementReferencesName(stmt, param.name))
        if (!anyRef) {
          context.report({ node: param, messageId: 'errUnused', data: { name: param.name } })
          return
        }

        const loggerCalls = loggerOnlyCalls(body)
        if (loggerCalls && !loggerCalls.every(c => isConsoleCall(c))) {
          context.report({ node, messageId: 'onlyLoggedByLogger', data: { callee: describeLoggerCallee(loggerCalls.find(c => !isConsoleCall(c))) } })
          return
        }

        let logs = 0
        while (logs < body.length && body[logs].type === 'ExpressionStatement' && isLoggerCall(body[logs].expression)) logs++
        if (logs === 0) return
        const tail = body.slice(logs)
        if (tail.length === 0) {
          // Only console-only bodies reach here: all-logger bodies were reported above.
          context.report({ node, messageId: 'onlyLogged', data: { method: body[0].expression.callee.property.name } })
          return
        }
        if (tail.every(stmt => dropsTheError(stmt, param.name))) {
          const prefix = body.slice(0, logs).map(s => s.expression)
          const nonConsole = prefix.find(c => !isConsoleCall(c))
          if (nonConsole) {
            context.report({ node, messageId: 'loggedThenDroppedByLogger', data: { callee: describeLoggerCallee(nonConsole) } })
          } else {
            context.report({ node, messageId: 'loggedThenDropped', data: { method: prefix[0].callee.property.name } })
          }
        }
      },
    }
  },
}
