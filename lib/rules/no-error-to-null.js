/**
 * no-error-to-null
 *
 * Flags the "error-to-default" anti-pattern: a catch block (or Promise
 * `.catch()` handler) whose effect is to silently convert every failure into
 * a bare default value (null, undefined, [], {}, false, 0, ''). The caller
 * cannot distinguish an expected absence (file-not-found, no-rows) from an
 * unexpected failure (network down, bug) and silently degrades.
 *
 *   // ❌ flagged
 *   try { return await readRole(name) } catch { return null }
 *   fetch('/api/x').then(r => r.json()).catch(() => [])
 *
 *   // ✅ allowed — expected case is discriminated, unknowns re-throw
 *   try { return await readRole(name) } catch (err) {
 *     if (err.code === 'ENOENT') return null
 *     throw err
 *   }
 *
 *   // ✅ allowed — err is surfaced before returning null for the data state
 *   try { await loadItems() } catch (err) {
 *     setError(err.message)
 *     return null
 *   }
 *
 * Firing logic (catch clause):
 *   - Top-level statement is `return <default value>` (or `return;`), where a
 *     default value is a bare literal, any string / number / boolean literal,
 *     or a constant identifier (SCREAMING_CASE, or a `const` bound to a
 *     literal): `return 'undecided'`, `return FALLBACK`
 *     (a returned expression that contains the error is never a literal, so
 *     `return { error: err.message }` stays allowed)
 *   - No preceding top-level statement contains a `throw` anywhere in its
 *     subtree (that would be a discriminator)
 *   - No preceding top-level statement surfaces the caught error by a
 *     non-logger reference (a call to a logger-shaped callee, see utils
 *     isLoggerCall, does not count as surfacing; a user-visible notifier does)
 *   - A returned NON-ZERO number (`return 1`, `return 2`) is an exit code or
 *     failure status and is not reported; `return 0` is
 *   - Param is not underscore-prefixed (matches caughtErrorsIgnorePattern)
 *
 * Firing logic (`.catch(fn)` handler, and the second argument of `.then(ok, fn)`):
 *   - fn is an arrow or function expression
 *   - Arrow expression body is a bare literal, OR block body has a top-level
 *     bare-literal return meeting the same discriminator/surfacing checks
 *   - First param (if any) is not underscore-prefixed
 */

const {
  containsThrow,
  describeBareLiteral,
  isBareLiteral,
  isStatusConstant,
  statementSurfacesErr,
  unwrapTs,
} = require('../utils')

function isIgnoredParam(param) {
  return param && param.type === 'Identifier' && param.name.startsWith('_')
}

/**
 * A value that stands in for the failure: a bare default (null, undefined,
 * false, 0, '', [], {}) or, since the status-literal extension, any string,
 * number or boolean literal, or a constant identifier (SCREAMING_CASE, or a
 * const bound to a literal). `return 'undecided'` and `return FALLBACK` are
 * the same swallow as `return null`: the caller reads a normal-looking value.
 */
function isDefaultValue(node, scope) {
  node = unwrapTs(node)
  return isBareLiteral(node) || isStatusConstant(node, scope)
}

function describeDefaultValue(node) {
  node = unwrapTs(node)
  if (!node || isBareLiteral(node)) return describeBareLiteral(node)
  if (node.type === 'Identifier') return node.name
  if (node.type === 'Literal') return typeof node.value === 'string' ? `'${node.value}'` : String(node.value)
  if (node.type === 'TemplateLiteral') return 'a string'
  return 'a constant'
}

/**
 * Walk top-level body. Return the first `return <bare>` statement that is
 * not guarded by a preceding throw OR a preceding err-surfacing statement.
 * Returns null if no unguarded bare return is present.
 */
function findUnguardedBareReturn(bodyStatements, errName, getScope) {
  for (let i = 0; i < bodyStatements.length; i++) {
    const stmt = bodyStatements[i]
    if (stmt.type !== 'ReturnStatement') continue
    if (!isDefaultValue(stmt.argument, getScope(stmt))) continue

    const earlier = bodyStatements.slice(0, i)
    const hasPrecedingThrow = earlier.some(containsThrow)
    if (hasPrecedingThrow) continue

    const hasPrecedingSurface = errName
      ? earlier.some(s => statementSurfacesErr(s, errName))
      : false
    if (hasPrecedingSurface) continue

    return stmt
  }
  return null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow catch/.catch handlers that convert every error into a bare default (null, [], {}, false, 0, undefined), a string or boolean literal, a plain template literal or a status constant (a non-zero number is an exit code and allowed) without discrimination or surfacing.',
      category: 'Possible Errors',
    },
    schema: [],
    messages: {
      catchToBare:
        'catch block returns {{value}} for every error — caller cannot tell a real failure from an expected absence. Discriminate the expected case (e.g. err.code === \'ENOENT\') and re-throw unknowns, or surface the error first. See fail-fast-coding skill.',
      promiseCatchToBare:
        '.catch(() => {{value}}) converts every promise rejection to {{value}} — the original error is lost. Check for the specific error you expect, or remove the .catch and let it propagate.',
    },
  },

  create(context) {
    const sourceCode = context.sourceCode || context.getSourceCode()
    const getScope = node => (sourceCode.getScope ? sourceCode.getScope(node) : context.getScope())

    return {
      CatchClause(node) {
        const param = node.param
        if (isIgnoredParam(param)) return

        const errName = param && param.type === 'Identifier' ? param.name : null
        const body = node.body.body
        const badReturn = findUnguardedBareReturn(body, errName, getScope)
        if (!badReturn) return

        context.report({
          node: badReturn,
          messageId: 'catchToBare',
          data: { value: describeDefaultValue(badReturn.argument) },
        })
      },

      CallExpression(node) {
        if (node.callee.type !== 'MemberExpression') return
        if (node.callee.computed) return
        if (node.callee.property.type !== 'Identifier') return
        // `.catch(fn)` and the rejection callback of `.then(ok, onErr)` are the same handler.
        const method = node.callee.property.name
        if (method !== 'catch' && method !== 'then') return
        // Cypress `.then({ timeout: 1 }, fn)`: an options object first, so the second argument is not a rejection handler.
        if (method === 'then' && node.arguments[0] && node.arguments[0].type === 'ObjectExpression') return
        const handler = node.arguments[method === 'catch' ? 0 : 1]
        if (!handler) return
        if (handler.type !== 'ArrowFunctionExpression' && handler.type !== 'FunctionExpression') return

        const param = handler.params[0]
        if (isIgnoredParam(param)) return

        const errName = param && param.type === 'Identifier' ? param.name : null

        if (handler.body.type !== 'BlockStatement') {
          if (isDefaultValue(handler.body, getScope(handler.body))) {
            context.report({
              node: handler.body,
              messageId: 'promiseCatchToBare',
              data: { value: describeDefaultValue(handler.body) },
            })
          }
          return
        }

        const body = handler.body.body
        const badReturn = findUnguardedBareReturn(body, errName, getScope)
        if (!badReturn) return

        context.report({
          node: badReturn,
          messageId: 'promiseCatchToBare',
          data: { value: describeDefaultValue(badReturn.argument) },
        })
      },
    }
  },
}
