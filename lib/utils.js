/**
 * Shared AST helpers for fail-fast rules.
 *
 * Kept deliberately small and dependency-free — each helper is a leaf node in
 * the plugin's internal call graph so individual rules stay easy to read and
 * tree-shake.
 */

const CONSOLE_METHODS = new Set(['log', 'warn', 'error', 'info', 'debug', 'trace'])

function isConsoleCall(expr) {
  if (!expr || expr.type !== 'CallExpression') return false
  const callee = expr.callee
  return callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    callee.object.name === 'console' &&
    callee.property.type === 'Identifier' &&
    CONSOLE_METHODS.has(callee.property.name)
}

/**
 * Is `expr` a call to something logger-shaped, whatever the logger is called?
 * The callee is a bare identifier or a non-computed member whose property is
 * one of log, warn, error, info, debug, trace: `log(x)`, `d.log(x)`,
 * `this.log(x)`, `ctx.logger.warn(x)`, `console.error(x)`. `await` and
 * optional-call wrappers (`d.log?.(x)`) are looked through.
 */
function isLoggerCall(expr) {
  while (expr && (expr.type === 'AwaitExpression' || expr.type === 'ChainExpression' || (expr.type === 'UnaryExpression' && expr.operator === 'void'))) {
    expr = expr.type === 'ChainExpression' ? expr.expression : expr.argument
  }
  if (!expr || expr.type !== 'CallExpression') return false
  const callee = expr.callee
  // A bare `error(...)` is a callback parameter, not a logger; the other names are.
  if (callee.type === 'Identifier') return callee.name !== 'error' && CONSOLE_METHODS.has(callee.name)
  return isLoggerMember(callee)
}

/**
 * Is `callee` a logger-shaped MEMBER expression (`console.error`, `logger.warn`,
 * `ctx.log.info`), by the same rules isLoggerCall applies to a call's callee?
 * Used for a handler passed by reference: `p.catch(console.error)`. A bare
 * identifier is never a reference (`p.catch(log)` is not reported).
 */
function isLoggerMember(callee) {
  callee = resolveLoggerHandler(callee)
  if (!callee || callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') return false
  const method = callee.property.name
  if (!CONSOLE_METHODS.has(method)) return false
  if (isNotifierObject(callee.object)) return false
  // `.error` is often a hand-off (`observer.error(err)`, `controller.error(err)`, `this.error(err)`):
  // it is a log only on `console` or on an object whose name has "log" as a whole word part.
  if (method === 'error') {
    const name = objectName(callee.object)
    return name !== null && (name === 'console' || isLogName(name))
  }
  return true
}

/**
 * Look through an optional chain (`logger?.error`) and a `.bind(...)` call
 * (`console.error.bind(console)`) to the member expression underneath.
 * Anything else is returned unchanged.
 */
function resolveLoggerHandler(node) {
  for (;;) {
    if (node && node.type === 'ChainExpression') node = node.expression
    else if (node && node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed &&
      node.callee.property.type === 'Identifier' && node.callee.property.name === 'bind') node = node.callee.object
    else return node
  }
}

/**
 * "log" (or "logger") as a whole word part: at the start of the name or after `_` or `$`
 * in any case (log, LOG, $log, api_log), or capitalised after a lowercase letter or digit
 * (appLog, appLOG, appLogger); and followed by the end, an uppercase letter, a digit, `_`
 * or `$`. dialog, catalog, blog, BLOG, CATALOG and loginForm are not logs.
 */
function isLogName(name) {
  return /(?:^|[_$])(?:log|Log|LOG)(?:ger)?(?![a-z])/.test(name) || /[a-z0-9](?:Log|LOG)(?:ger)?(?![a-z])/.test(name)
}

/** The name of a call's object: an identifier, or the last property of a member chain; null for `this` and anything else. */
function objectName(object) {
  if (object.type === 'Identifier') return object.name
  if (object.type === 'MemberExpression' && !object.computed && object.property.type === 'Identifier') return object.property.name
  return null
}

const NOTIFIER_NAMES = new Set(['toast', 'notify', 'notification', 'notifications', 'notifier', 'message', 'snackbar', 'toaster'])

/**
 * A user-visible notifier (`toast.error(...)`, `this.notify.warn(...)`,
 * `ui.snackbar.error(...)`, `message.error(...)`) shows the error to the user,
 * so a call on it is surfacing, not logging. The object's own name (an
 * identifier, or the last property of a member chain) is compared, ignoring case.
 */
function isNotifierObject(object) {
  const name = objectName(object)
  return name !== null && NOTIFIER_NAMES.has(name.replace(/^\$/, '').toLowerCase())
}

/** The printable callee of a logger call, for messages (`d.log`, `log`). */
function describeLoggerCallee(expr) {
  while (expr && (expr.type === 'AwaitExpression' || expr.type === 'ChainExpression' || (expr.type === 'UnaryExpression' && expr.operator === 'void'))) {
    expr = expr.type === 'ChainExpression' ? expr.expression : expr.argument
  }
  return describeLoggerReference(expr.callee)
}

/** The printable name of a logger callee or by-reference handler (`log.error`, `console.warn`, `log`). */
function describeLoggerReference(callee) {
  callee = resolveLoggerHandler(callee)
  if (callee.type === 'Identifier') return callee.name
  const object = callee.object
  const left = object.type === 'Identifier' ? object.name
    : object.type === 'ThisExpression' ? 'this'
      : object.type === 'Super' ? 'super'
        : object.type === 'MemberExpression' && !object.computed && object.property.type === 'Identifier' ? object.property.name
          : '...'
  return `${left}.${callee.property.name}`
}

/**
 * Is `node` a constant status value: a string, number, boolean, null or
 * undefined literal, or an identifier that names one?
 *
 * An identifier counts when it is SCREAMING_CASE (two or more characters,
 * `FALLBACK`, `UNDECIDED`, `NOT_FOUND`) or resolves, through `scope`, to a
 * `const` whose initialiser is a literal (`const status = 'undecided'`).
 * Anything else (a call, an object, a template with expressions, a let) is not
 * a constant, so it never counts.
 *
 * A NON-ZERO number (literal, signed literal, or a const bound to one) is an
 * exit code or error status that signals failure (`return 1`, `return 2`), so
 * it never counts; `0` still does.
 */
function isNonZeroNumeric(literal) {
  if (literal.bigint !== undefined) return !/^0+$/.test(String(literal.bigint))
  if (typeof literal.value === 'bigint') return literal.value !== BigInt(0)
  return typeof literal.value === 'number' && literal.value !== 0
}

function isNumericLiteral(literal) {
  return literal.bigint !== undefined || typeof literal.value === 'number' || typeof literal.value === 'bigint'
}

/** Strip TS `as`, `satisfies`, non-null and old-style `<T>x` wrappers: `2 as const`, `x!`, `<const>'x'`. */
function unwrapTs(node) {
  while (node && (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression' || node.type === 'TSNonNullExpression' || node.type === 'TSTypeAssertion')) node = node.expression
  return node
}

/** `require('./x')`, `require('./x').NAME`, or a `require(...)` call chain: a CommonJS import, like an ESM one. */
function isRequireExpression(node) {
  node = unwrapTs(node)
  while (node && node.type === 'MemberExpression') node = unwrapTs(node.object)
  return !!node && node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require'
}

function isStatusConstant(node, scope) {
  node = unwrapTs(node)
  if (!node) return false
  if (node.type === 'Literal') return !node.regex && !isNonZeroNumeric(node)
  if (node.type === 'Identifier' && node.name === 'undefined') return true
  if (node.type === 'UnaryExpression' && (node.operator === '-' || node.operator === '+') && node.argument.type === 'Literal' && isNumericLiteral(node.argument)) return !isNonZeroNumeric(node.argument)
  if (node.type === 'TemplateLiteral') return node.expressions.length === 0
  if (node.type !== 'Identifier') return false
  const screaming = /^[A-Z][A-Z0-9_]+$/.test(node.name)
  for (let s = scope; s; s = s.upper) {
    const variable = s.set && s.set.get(node.name)
    if (!variable) continue
    const def = variable.defs[0]
    const rawInit = def && def.type === 'Variable' && def.parent && def.parent.kind === 'const' ? def.node.init : null
    const init = unwrapTs(rawInit)
    if (init && init.type === 'Literal' && !init.regex) return !isNonZeroNumeric(init)
    if (init && init.type === 'UnaryExpression' && (init.operator === '-' || init.operator === '+') && init.argument.type === 'Literal' && isNumericLiteral(init.argument)) return !isNonZeroNumeric(init.argument)
    if (init && isRequireExpression(init)) return false
    if (init && init.type === 'MemberExpression') return false
    if (def && def.type === 'Variable' && def.name && def.name.parent && def.name.parent.type === 'AssignmentPattern' && def.name.parent.left === def.name) {
      const dflt = unwrapTs(def.name.parent.right)
      if (dflt && dflt.type === 'Literal' && !dflt.regex && isNumericLiteral(dflt) && isNonZeroNumeric(dflt)) return false
      if (dflt && dflt.type === 'UnaryExpression' && (dflt.operator === '-' || dflt.operator === '+') && dflt.argument.type === 'Literal' && isNumericLiteral(dflt.argument) && isNonZeroNumeric(dflt.argument)) return false
    }
    if (def && def.type === 'ImportBinding') return false
    return screaming
  }
  return screaming
}

function referencesName(node, name) {
  if (!node || !name) return false
  if (node.type === 'Identifier') return node.name === name
  if (node.type === 'MemberExpression') {
    return referencesName(node.object, name) || (node.computed && referencesName(node.property, name))
  }
  if (node.type === 'CallExpression') {
    return referencesName(node.callee, name) || node.arguments.some(a => referencesName(a, name))
  }
  if (node.type === 'NewExpression') {
    return referencesName(node.callee, name) || node.arguments.some(a => referencesName(a, name))
  }
  if (node.type === 'TemplateLiteral') {
    return node.expressions.some(e => referencesName(e, name))
  }
  if (node.type === 'BinaryExpression' || node.type === 'LogicalExpression') {
    return referencesName(node.left, name) || referencesName(node.right, name)
  }
  if (node.type === 'ConditionalExpression') {
    return referencesName(node.test, name) || referencesName(node.consequent, name) || referencesName(node.alternate, name)
  }
  if (node.type === 'ObjectExpression') {
    return node.properties.some(p => p.type === 'Property' && referencesName(p.value, name))
  }
  if (node.type === 'ArrayExpression') {
    return node.elements.some(e => e && referencesName(e, name))
  }
  if (node.type === 'TSAsExpression' || node.type === 'TSTypeAssertion' || node.type === 'TSNonNullExpression') {
    return referencesName(node.expression, name)
  }
  if (node.type === 'AwaitExpression' || node.type === 'UnaryExpression' || node.type === 'SpreadElement') {
    return referencesName(node.argument, name)
  }
  if (node.type === 'AssignmentExpression') {
    return referencesName(node.left, name) || referencesName(node.right, name)
  }
  if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
    if (node.body.type === 'BlockStatement') {
      return node.body.body.some(s => statementReferencesName(s, name))
    }
    return referencesName(node.body, name)
  }
  return false
}

function statementReferencesName(stmt, name) {
  if (!stmt) return false
  if (stmt.type === 'ExpressionStatement') return referencesName(stmt.expression, name)
  if (stmt.type === 'ReturnStatement') return stmt.argument ? referencesName(stmt.argument, name) : false
  if (stmt.type === 'ThrowStatement') return referencesName(stmt.argument, name)
  if (stmt.type === 'VariableDeclaration') return stmt.declarations.some(d => d.init && referencesName(d.init, name))
  if (stmt.type === 'IfStatement') {
    return referencesName(stmt.test, name) ||
      statementReferencesName(stmt.consequent, name) ||
      (stmt.alternate && statementReferencesName(stmt.alternate, name))
  }
  if (stmt.type === 'BlockStatement') return stmt.body.some(s => statementReferencesName(s, name))
  return false
}

/**
 * Does a statement surface `errName` in a way that counts as "the user will
 * see this error"? `console.*(err)` does NOT count — it's log-only. This
 * walks the whole subtree so nested references (e.g. inside an `if` branch)
 * are classified correctly, while refusing to descend into console calls or
 * nested function bodies (a different scope).
 */
function statementSurfacesErr(stmt, errName) {
  if (!stmt || !errName) return false
  return hasNonConsoleErrRef(stmt, errName)
}

function hasNonConsoleErrRef(node, errName) {
  if (!node || typeof node !== 'object') return false
  if (node.type === 'CallExpression' && isLoggerCall(node)) return false
  // Descend into nested arrows/functions — they capture the outer err, and
  // passing err into e.g. `setState(prev => ({ …, error: err.message }))`
  // counts as surfacing even though the reference lives in an inner scope.
  if (node.type === 'Identifier' && node.name === errName) return true
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue
    const value = node[key]
    if (!value || typeof value !== 'object') continue
    if (Array.isArray(value)) {
      for (const v of value) {
        if (v && typeof v === 'object' && hasNonConsoleErrRef(v, errName)) return true
      }
    } else if (typeof value.type === 'string') {
      if (hasNonConsoleErrRef(value, errName)) return true
    }
  }
  return false
}

function containsThrow(node) {
  if (!node || typeof node !== 'object') return false
  if (node.type === 'ThrowStatement') return true
  // Don't descend into nested functions — their throws belong to a different scope
  if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
    return false
  }
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue
    const value = node[key]
    if (!value || typeof value !== 'object') continue
    if (Array.isArray(value)) {
      for (const v of value) {
        if (v && typeof v === 'object' && containsThrow(v)) return true
      }
    } else if (typeof value.type === 'string') {
      if (containsThrow(value)) return true
    }
  }
  return false
}

/**
 * Is `node` a "bare" literal value — the degenerate defaults that
 * error-to-null handlers silently return?
 *
 *   null, undefined (identifier or literal), false, 0, '', [], {}
 *
 * `return;` (no argument) is treated as bare (implicit undefined).
 */
function isBareLiteral(node) {
  if (!node) return true
  if (node.type === 'Literal') {
    return node.value === null || node.value === false || node.value === 0 || node.value === ''
  }
  if (node.type === 'Identifier' && node.name === 'undefined') return true
  if (node.type === 'ArrayExpression' && node.elements.length === 0) return true
  if (node.type === 'ObjectExpression' && node.properties.length === 0) return true
  return false
}

function describeBareLiteral(node) {
  if (!node) return 'undefined'
  if (node.type === 'Literal') {
    if (node.value === null) return 'null'
    if (node.value === '') return "''"
    return String(node.value)
  }
  if (node.type === 'Identifier' && node.name === 'undefined') return 'undefined'
  if (node.type === 'ArrayExpression') return '[]'
  if (node.type === 'ObjectExpression') return '{}'
  return 'a default value'
}

/**
 * Is `node` the callee of a `new X(...)` where X is `Error` or any identifier
 * ending in `Error` (e.g. `TypeError`, `AuthError`, `ValidationError`)? This
 * matches both the built-in subclasses and user-defined error classes, which
 * share the same context-chaining contract.
 */
function isErrorConstructor(node) {
  if (!node || node.type !== 'Identifier') return false
  return node.name === 'Error' || /Error$/.test(node.name)
}

/**
 * Collect every `ThrowStatement` node inside `stmt`, descending through
 * blocks / if / try / etc. but stopping at nested function bodies (a throw
 * inside an uncalled arrow belongs to a different scope).
 */
function collectThrows(node, out) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'ThrowStatement') {
    out.push(node)
    return
  }
  if (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  ) {
    return
  }
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue
    const value = node[key]
    if (!value || typeof value !== 'object') continue
    if (Array.isArray(value)) {
      for (const v of value) {
        if (v && typeof v === 'object') collectThrows(v, out)
      }
    } else if (typeof value.type === 'string') {
      collectThrows(value, out)
    }
  }
}

module.exports = {
  CONSOLE_METHODS,
  isConsoleCall,
  isLoggerCall,
  isLoggerMember,
  describeLoggerCallee,
  describeLoggerReference,
  unwrapTs,
  isStatusConstant,
  referencesName,
  statementReferencesName,
  statementSurfacesErr,
  containsThrow,
  isBareLiteral,
  describeBareLiteral,
  isErrorConstructor,
  collectThrows,
}
