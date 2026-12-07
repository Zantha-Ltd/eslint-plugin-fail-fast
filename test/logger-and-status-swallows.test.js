/**
 * Kanban #7550: no-swallowing-catch reports a catch (try/catch and promise
 * .catch) whose body is only logger-shaped calls, whatever the logger is
 * called; no-error-to-null reports a catch that returns a status literal or
 * constant. The MUTATION CONTROL cases below are the exact shapes that passed
 * lint in zantha-mcp src/lib/bench-runner.ts (bench audit, #7548); each must
 * fail on the rules as they were before this change.
 */

const { test } = require('node:test')
const path = require('path')
const req = require('module').createRequire(path.join(process.env.ESLINT_FROM || path.join(__dirname, '..', 'node_modules'), 'x.js'))
const { RuleTester } = req('eslint')
const major = Number(req('eslint/package.json').version.split('.')[0])
const swallowRule = require('../lib/rules/no-swallowing-catch')
const toNullRule = require('../lib/rules/no-error-to-null')

const tester = new RuleTester(major >= 9
  ? { languageOptions: { ecmaVersion: 'latest', sourceType: 'module' } }
  : { parserOptions: { ecmaVersion: 2022, sourceType: 'module' } })
const wrap = (body) => `async function f(d, items) { for (const it of items) { try { await it.run() } catch (err) { ${body} } } }`
const promiseWrap = (handler) => `async function f(d, p) { await p.${handler} }`

test('no-swallowing-catch: logger-only catch (try/catch)', () => {
  tester.run('no-swallowing-catch', swallowRule, {
    valid: [
      { name: 'reject(err) is a hand-off, not a logger', code: wrap('reject(err)') },
      { name: 'next(err)', code: wrap('next(err)') },
      { name: 'handler(err)', code: wrap('handler(err)') },
      { name: 'cb(err)', code: wrap('cb(err)') },
      { name: 'rethrow after logger call', code: wrap('d.warn(err); throw err') },
      { name: 'logger call then a real call', code: wrap('d.warn(err); recover(err)') },
      { name: 'logger call then a returned value', code: wrap('d.warn(err); return { ok: false, error: String(err) }') },
      { name: 'logger call then a non-bare return', code: wrap('d.warn(err); return null') },
      { name: 'logger call then a counter on a non-console logger is not widened', code: wrap('d.warn(err); failed++') },
      { name: 'method not logger-shaped (logError)', code: wrap('d.logError(err)') },
      { name: 'computed member is not logger-shaped', code: wrap('d["log"](err)') },
      { name: 'underscore param is intentional', code: 'async function f(d) { try { await g() } catch (_e) { d.log("x") } }' },
    ],
    invalid: [
      { name: 'REAL bench-runner.ts:276 shape as a try/catch: injected d.log only', code: wrap('d.log(`[bench-runner] heartbeat failed: ${err instanceof Error ? err.message : String(err)}`)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'injected d.warn(err) (fact 2174 shape)', code: wrap('d.warn(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'bare identifier logger', code: wrap('log(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'this.log', code: wrap('this.log(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'ctx.logger.warn', code: wrap('ctx.logger.warn(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'several logger calls', code: wrap('logger.error("x", err); logger.info("done")'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'logger call then a bare return', code: wrap('d.warn(err); return;'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'awaited logger call', code: wrap('await d.log(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'log.debug (was a documented known limitation before #7550)', code: "function f() { try { risky() } catch (err) { log.debug('risky failed', err) } }", errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'console then another logger', code: wrap('console.error(err); d.warn(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
    ],
  })
})

test('no-swallowing-catch: logger-only promise .catch handler', () => {
  tester.run('no-swallowing-catch', swallowRule, {
    valid: [
      { name: '.catch(reject)', code: promiseWrap('catch(reject)') },
      { name: '.catch(err => reject(err))', code: promiseWrap('catch(err => reject(err))') },
      { name: '.catch(err => next(err))', code: promiseWrap('catch(err => next(err))') },
      { name: '.catch(err => { handler(err) })', code: promiseWrap('catch(err => { handler(err) })') },
      { name: '.catch rethrow', code: promiseWrap('catch(err => { d.log(err); throw err })') },
      { name: '.catch logger then return of a value', code: promiseWrap('catch(err => { d.log(err); return fallback(err) })') },
      { name: '.catch with underscore param is intentional', code: promiseWrap('catch(_e => d.log("x"))') },
      { name: '.catch with no handler function', code: promiseWrap('catch()') },
    ],
    invalid: [
      {
        name: 'REAL bench-runner.ts:258 shape: block body that only calls the injected d.log',
        code: `async function f(d, client, row, key) {
  const drive = runDrive(d, client, row).catch((err) => {
    d.log(\`[bench-runner] drive of \${JSON.stringify(key)} crashed outside its own error path: \${err instanceof Error ? err.message : String(err)}\`);
  });
}`,
        errors: [{ messageId: 'promiseOnlyLogged' }],
      },
      {
        name: 'REAL bench-runner.ts:276 shape: concise arrow that only calls d.log',
        code: `function f(d, key) { const timer = setInterval(() => { d.store.heartbeat(key, 1).catch((err) => d.log(\`[bench-runner] heartbeat failed: \${err instanceof Error ? err.message : String(err)}\`)); }, 1) }`,
        errors: [{ messageId: 'promiseOnlyLogged' }],
      },
      { name: 'function expression handler', code: promiseWrap('catch(function (err) { d.warn(err) })'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: 'console in a promise .catch', code: promiseWrap('catch(err => console.error(err))'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: 'logger then bare return', code: promiseWrap('catch(err => { logger.error(err); return })'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: 'no param at all', code: promiseWrap('catch(() => d.log("failed"))'), errors: [{ messageId: 'promiseOnlyLogged' }] },
    ],
  })
})

test('no-error-to-null: catch that returns a status literal or constant', () => {
  const inCatch = (body, pre = '') => `${pre}\nfunction f() { try { risky() } catch (err) { ${body} } }`
  const inPromise = (handler, pre = '') => `${pre}\nasync function f(p) { await p.catch(${handler}) }`
  tester.run('no-error-to-null', toNullRule, {
    valid: [
      { name: 'REAL bench-runner.ts:725-727 shape: err.message is in the returned expression', code: inCatch("if (!(err instanceof Error)) throw err; return answer('undecided', err.message, { arm: mine.arm })") },
      { name: 'returns an object containing err', code: inCatch("return { status: 'failed', error: err }") },
      { name: 'returns a string built from err', code: inCatch('return `failed: ${err.message}`') },
      { name: 'rethrow before the literal return', code: inCatch("if (err.code !== 'ENOENT') throw err; return 'absent'") },
      { name: 'rethrow', code: inCatch('throw err') },
      { name: 'err surfaced by a real call, then literal', code: inCatch("setError(err.message); return 'failed'") },
      { name: 'lowercase identifier not bound to a literal', code: inCatch('return fallback') },
      { name: 'const bound to a call is not a constant', code: inCatch('return fallback', 'const fallback = make()') },
      { name: 'let bound to a literal is not a constant', code: inCatch('return mode', "let mode = 'x'") },
      { name: 'call expression return', code: inCatch("return answer('undecided')") },
      { name: 'underscore param', code: inCatch("return 'x'").replace('(err)', '(_err)') },
      { name: 'promise .catch returning the error', code: inPromise('err => err') },
      { name: 'promise .catch rethrows', code: inPromise('err => { throw err }') },
      { name: 'promise .catch returning object with err', code: inPromise('err => ({ error: err })') },
    ],
    invalid: [
      { name: 'string literal', code: inCatch("return 'undecided'"), errors: [{ messageId: 'catchToBare', data: { value: "'undecided'" } }] },
      { name: 'REAL 725 shape with the error dropped from the answer and no rethrow guard', code: inCatch("return 'undecided'"), errors: [{ messageId: 'catchToBare' }] },      { name: 'true', code: inCatch('return true'), errors: [{ messageId: 'catchToBare', data: { value: 'true' } }] },
      { name: 'non-zero number', code: inCatch('return 1'), errors: [{ messageId: 'catchToBare', data: { value: '1' } }] },
      { name: 'negative number', code: inCatch('return -1'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'plain template literal', code: inCatch('return `none`'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'SCREAMING_CASE constant', code: inCatch('return FALLBACK'), errors: [{ messageId: 'catchToBare', data: { value: 'FALLBACK' } }] },
      { name: 'const bound to a literal', code: inCatch('return status', "const status = 'undecided'"), errors: [{ messageId: 'catchToBare', data: { value: 'status' } }] },
      { name: 'console log then literal (console never surfaces)', code: inCatch("console.error(err); return 'undecided'"), errors: [{ messageId: 'catchToBare' }] },
      { name: 'no err binding', code: 'function f() { try { risky() } catch { return "x" } }', errors: [{ messageId: 'catchToBare' }] },
      { name: 'promise .catch concise string', code: inPromise("() => 'undecided'"), errors: [{ messageId: 'promiseCatchToBare' }] },
      { name: 'promise .catch concise constant', code: inPromise('() => FALLBACK'), errors: [{ messageId: 'promiseCatchToBare' }] },
      { name: 'promise .catch block returning true', code: inPromise('err => { return true }'), errors: [{ messageId: 'promiseCatchToBare' }] },
    ],
  })
})
