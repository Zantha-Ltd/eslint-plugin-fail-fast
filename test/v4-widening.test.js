/**
 * Kanban #7553, 4.0.0 widening: logger handlers by reference, a non-console
 * logger followed by continue/break/a counter, and TS wrappers unwrapped at the
 * returned node in no-error-to-null.
 */

const { test } = require('node:test')
const { RuleTester } = require('eslint')
const swallowRule = require('../lib/rules/no-swallowing-catch')
const toNullRule = require('../lib/rules/no-error-to-null')

const js = new RuleTester({ parserOptions: { ecmaVersion: 2022, sourceType: 'module' } })
const ts = new RuleTester({
  parser: require.resolve('@typescript-eslint/parser'),
  parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
})
const loop = (body) => `async function f(d, items) { for (const it of items) { try { await it.run() } catch (err) { ${body} } } }`
const promiseWrap = (call) => `async function f(p, ok) { await p.${call} }`
const inCatch = (body, pre = '') => `${pre}\nfunction f() { try { risky() } catch (err) { ${body} } }`

test('no-swallowing-catch 4.0: non-console logger then continue, break, counter or flag', () => {
  js.run('no-swallowing-catch', swallowRule, {
    valid: [
      { name: 'logger then a returned value', code: loop('d.warn(err); return { ok: false, error: String(err) }') },
      { name: 'logger then a real call', code: loop('d.warn(err); recover(err); continue') },
      { name: 'logger then throw', code: loop('logger.warn({ err }); throw err') },
      { name: 'logger then continue carrying the error somewhere', code: loop('logger.warn(err); errors.push(err); continue') },
      { name: 'logger then a write to a non-local target', code: loop('d.warn(err); location.href = "/x"') },
      { name: 'toast then continue is surfacing', code: loop('toast.error(err.message); continue') },
      { name: 'notify then counter is surfacing', code: loop('notify.warn(err); failed++') },
      { name: 'this.error hand-off then continue', code: loop('this.error(err); continue') },
      { name: 'observer.error hand-off then break', code: loop('observer.error(err); break') },
    ],
    invalid: [
      { name: 'logger.warn then continue', code: loop('logger.warn({ err }); continue'), errors: [{ messageId: 'loggedThenDropped', data: { callee: 'logger.warn' } }] },
      { name: 'logger.error then break', code: loop('logger.error(err); break'), errors: [{ messageId: 'loggedThenDropped', data: { callee: 'logger.error' } }] },
      { name: 'd.warn then counter', code: loop('d.warn(err); failed++'), errors: [{ messageId: 'loggedThenDropped', data: { callee: 'd.warn' } }] },
      { name: 'd.log then flag', code: loop('d.log(err); ok = false'), errors: [{ messageId: 'loggedThenDropped' }] },
      { name: 'bare log then continue', code: loop('log(err); continue'), errors: [{ messageId: 'loggedThenDropped', data: { callee: 'log' } }] },
      { name: 'req.log.error then continue names the last two segments', code: loop('req.log.error(err); continue'), errors: [{ messageId: 'loggedThenDropped', data: { callee: 'log.error' } }] },
      { name: 'd.warn then return null (4.0: same tail as console)', code: loop('d.warn(err); return null'), errors: [{ messageId: 'loggedThenDropped' }] },
      { name: 'two loggers then continue', code: loop('d.warn(err); logger.info(err); continue'), errors: [{ messageId: 'loggedThenDropped' }] },
      { name: 'console then continue keeps its callee', code: loop('console.warn(err); continue'), errors: [{ messageId: 'loggedThenDropped', data: { callee: 'console.warn' } }] },
    ],
  })
})

test('no-swallowing-catch 4.0: logger member passed by reference as a promise handler', () => {
  js.run('no-swallowing-catch', swallowRule, {
    valid: [
      { name: 'toast.error is a notifier', code: promiseWrap('catch(toast.error)') },
      { name: 'notify.warn is a notifier', code: promiseWrap('catch(notify.warn)') },
      { name: 'message.error is a notifier', code: promiseWrap('then(ok, message.error)') },
      { name: 'snackbar.error is a notifier', code: promiseWrap('catch(snackbar.error)') },
      { name: 'handleError identifier', code: promiseWrap('catch(handleError)') },
      { name: 'bare log identifier is not a reference', code: promiseWrap('catch(log)') },
      { name: 'bare error identifier', code: promiseWrap('catch(error)') },
      { name: 'this.error is a hand-off', code: promiseWrap('catch(this.error)') },
      { name: 'observer.error is a hand-off', code: promiseWrap('catch(observer.error)') },
      { name: 'dialog.error is not a log name', code: promiseWrap('catch(dialog.error)') },
      { name: 'member that is not logger-shaped', code: promiseWrap('catch(handlers.onFail)') },
      { name: 'computed member', code: promiseWrap('catch(console["error"])') },
      { name: 'rethrowing arrow', code: promiseWrap('catch(e => { throw e })') },
      { name: 'rethrowing function', code: promiseWrap('catch(function (e) { throw e })') },
      { name: 'logger as the success handler of then(fn) is not a rejection handler', code: promiseWrap('then(console.log)') },
      { name: 'logger as the first then argument with a real rejection handler', code: promiseWrap('then(console.log, handleError)') },
      { name: 'Cypress then(options, logger.warn) is not a rejection handler', code: promiseWrap('then({ timeout: 1 }, console.log)') },
      { name: 'catch() with no handler', code: promiseWrap('catch()') },
      { name: 'non-logger .bind stays valid', code: promiseWrap('catch(handleError.bind(this))') },
    ],
    invalid: [
      { name: 'p.catch(console.error)', code: promiseWrap('catch(console.error)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'console.error' } }] },
      { name: 'p.catch(console.warn)', code: promiseWrap('catch(console.warn)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'console.warn' } }] },
      { name: 'p.catch(logger.error)', code: promiseWrap('catch(logger.error)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'logger.error' } }] },
      { name: 'p.catch(ctx.log.error)', code: promiseWrap('catch(ctx.log.error)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'log.error' } }] },
      { name: 'p.catch(d.warn)', code: promiseWrap('catch(d.warn)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'd.warn' } }] },
      { name: 'p.catch(this.log)', code: promiseWrap('catch(this.log)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'this.log' } }] },
      { name: 'p.then(ok, console.log)', code: promiseWrap('then(ok, console.log)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'console.log' } }] },
      { name: 'p.then(ok, logger.warn)', code: promiseWrap('then(ok, logger.warn)'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: 'p.catch(logger?.error) optional chain', code: promiseWrap('catch(logger?.error)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'logger.error' } }] },
      { name: 'p.catch(console.error.bind(console))', code: promiseWrap('catch(console.error.bind(console))'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'console.error' } }] },
      { name: 'p.catch(logger.error.bind(logger))', code: promiseWrap('catch(logger.error.bind(logger))'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'logger.error' } }] },
    ],
  })
})

test('no-error-to-null 4.0: TS as, satisfies and non-null unwrapped at the returned node', () => {
  ts.run('no-error-to-null', toNullRule, {
    valid: [
      { name: 'return 1 as const is an exit code', code: inCatch('return 1 as const') },
      { name: 'return <const>1 old-style assertion is an exit code', code: inCatch('return <const>1') },
      { name: 'return -1 as const', code: inCatch('return -1 as const') },
      { name: 'return 2 satisfies number', code: inCatch('return 2 satisfies number') },
      { name: 'return imported constant with non-null', code: inCatch('return EXIT_FAILURE!', "import { EXIT_FAILURE } from './codes'") },
      { name: 'return member-initialised constant as const', code: inCatch('return EXIT_FAILURE as const', 'const EXIT_FAILURE = codes.FAILURE') },
      { name: 'return a call as T', code: inCatch('return compute(err) as Result') },
      { name: 'return an object carrying the error as const', code: inCatch('return { error: err.message } as const') },
      { name: 'return err as T', code: inCatch('return err as Foo') },
      { name: 'rethrow', code: inCatch('throw err') },
      { name: 'concise catch handler returning a non-zero number as const', code: 'p.catch(() => 1 as const)' },
    ],
    invalid: [
      { name: "return 'x' as const", code: inCatch("return 'x' as const"), errors: [{ messageId: 'catchToBare', data: { value: "'x'" } }] },
      { name: "return 'x' satisfies string", code: inCatch("return 'x' satisfies string"), errors: [{ messageId: 'catchToBare', data: { value: "'x'" } }] },
      { name: 'return FALLBACK!', code: inCatch('return FALLBACK!'), errors: [{ messageId: 'catchToBare', data: { value: 'FALLBACK' } }] },
      { name: 'return local const literal non-null', code: inCatch('return status!', "const status = 'undecided'"), errors: [{ messageId: 'catchToBare' }] },
      { name: 'nested wrappers', code: inCatch("return ('x' as const) satisfies string"), errors: [{ messageId: 'catchToBare' }] },
      { name: 'nested non-null over as', code: inCatch('return (FALLBACK as string)!'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'return 0 as const', code: inCatch('return 0 as const'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'return false as const', code: inCatch('return false as const'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'concise .catch(() => [] as T[])', code: 'p.catch(() => [] as T[])', errors: [{ messageId: 'promiseCatchToBare', data: { value: '[]' } }] },
      { name: 'return [] as string[]', code: inCatch('return [] as string[]'), errors: [{ messageId: 'catchToBare', data: { value: '[]' } }] },
      { name: 'return {} as Cfg', code: inCatch('return {} as Cfg'), errors: [{ messageId: 'catchToBare', data: { value: '{}' } }] },
      { name: 'logger then return [] as T[]', code: inCatch('log.warn(err); return [] as T[]'), errors: [{ messageId: 'catchToBare', data: { value: '[]' } }] },
      { name: "old-style <const>'x' assertion", code: inCatch("return <const>'x'"), errors: [{ messageId: 'catchToBare', data: { value: "'x'" } }] },
      { name: 'null as T', code: inCatch('return null as Foo | null'), errors: [{ messageId: 'catchToBare', data: { value: 'null' } }] },
      { name: "concise .catch(() => 'x' as const)", code: "p.catch(() => 'x' as const)", errors: [{ messageId: 'promiseCatchToBare', data: { value: "'x'" } }] },
      { name: "block .catch returning 'x' as const", code: "p.catch(err => { return 'x' as const })", errors: [{ messageId: 'promiseCatchToBare' }] },
      { name: ".then(ok, () => 'x' satisfies string)", code: "p.then(ok, () => 'x' satisfies string)", errors: [{ messageId: 'promiseCatchToBare' }] },
    ],
  })
})
