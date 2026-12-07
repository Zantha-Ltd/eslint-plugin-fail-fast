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
      { name: 'logger call then a non-nothing return', code: wrap('d.warn(err); return 5') },
      { name: 'logger call then a counter that reads err', code: wrap('d.warn(err); last = err') },
      { name: 'logger call then a write to a non-local target', code: wrap('d.warn(err); location.href = "/x"') },
      { name: 'logger call then a real call', code: wrap('logger.warn({ err }); counter.inc()') },
      { name: 'notifier then continue surfaces to the user', code: wrap('toast.error(err.message); continue') },
      { name: 'method not logger-shaped (logError)', code: wrap('d.logError(err)') },
      { name: 'computed member is not logger-shaped', code: wrap('d["log"](err)') },
      { name: 'underscore param is intentional', code: 'async function f(d) { try { await g() } catch (_e) { d.log("x") } }' },
      { name: 'toast.error shows the error to the user', code: wrap('toast.error(err.message)') },
      { name: 'notify.warn', code: wrap('notify.warn(err)') },
      { name: 'notification.error', code: wrap('notification.error(err)') },
      { name: 'message.error', code: wrap('message.error(String(err))') },
      { name: 'snackbar.error', code: wrap('snackbar.error(err)') },
      { name: 'this.toast.error (last member of the chain)', code: wrap('this.toast.error(err)') },
      { name: 'ui.Toast.error (case-insensitive)', code: wrap('ui.Toast.error(err)') },
      { name: 'toast.error then bare return', code: wrap('toast.error(err); return;') },
      { name: 'rxjs s.error(err) is a hand-off', code: wrap('s.error(err)') },
      { name: 'observer.error(err)', code: wrap('observer.error(err)') },
      { name: 'WHATWG controller.error(err)', code: wrap('controller.error(err)') },
      { name: 'oclif/Rollup this.error(err)', code: wrap('this.error(err)') },
      { name: 'bare callback param error(err)', code: wrap('error(err)') },
      { name: '.error on dialog is not a logger (log inside a word)', code: wrap('dialog.error(err)') },
      { name: '.error on catalog is not a logger', code: wrap('catalog.error(err)') },
      { name: '.error on blog is not a logger', code: wrap('blog.error(err)') },
      { name: 'this.$toast.info is a notifier (leading $ stripped)', code: wrap('this.$toast.info(err.message)') },
      { name: '$notify.warn is a notifier', code: wrap('$notify.warn(err)') },
      { name: '.error on BLOG is not a logger', code: wrap('BLOG.error(err)') },
      { name: '.error on CATALOG is not a logger', code: wrap('CATALOG.error(err)') },
      { name: '.error on loginForm is not a logger', code: wrap('loginForm.error(err)') },
      { name: '.error on appLogin is not a logger', code: wrap('appLogin.error(err)') },
      { name: 'notifier.error', code: wrap('notifier.error(err)') },
      { name: 'notifications.warn', code: wrap('notifications.warn(err)') },
      { name: 'this.toaster.error', code: wrap('this.toaster.error(err)') },
      { name: 'observer.error then bare return', code: wrap('observer.error(err); return;') },
      { name: 'other methods on a hand-off object are still loggers elsewhere: subscriber.complete is not logger-shaped', code: wrap('subscriber.complete(err)') },
    ],
    invalid: [
      { name: 'REAL bench-runner.ts:276 shape as a try/catch: injected d.log only', code: wrap('d.log(`[bench-runner] heartbeat failed: ${err instanceof Error ? err.message : String(err)}`)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'injected d.warn(err) (fact 2174 shape)', code: wrap('d.warn(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on console', code: wrap('console.error(err); d.warn(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on a name containing log: logger.error', code: wrap('logger.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on ctx.log', code: wrap('ctx.log.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on d.logger', code: wrap('d.logger.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on this.log', code: wrap('this.log.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'other methods stay logger-shaped on any object: observer.warn', code: wrap('observer.warn(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'bare identifier logger', code: wrap('log(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'this.log', code: wrap('this.log(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'ctx.logger.warn', code: wrap('ctx.logger.warn(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'several logger calls', code: wrap('logger.error("x", err); logger.info("done")'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'logger call then a bare return', code: wrap('d.warn(err); return;'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'awaited logger call', code: wrap('await d.log(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'log.debug (was a documented known limitation before #7550)', code: "function f() { try { risky() } catch (err) { log.debug('risky failed', err) } }", errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'a logger whose object merely contains a notifier word (messageLog.error) is still a logger', code: wrap('messageLog.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'console then another logger', code: wrap('console.log(err); d.warn(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on ctxLog (camelCase boundary)', code: wrap('ctxLog.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on appLogger', code: wrap('appLogger.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on d_log (after underscore)', code: wrap('d_log.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on $log (after dollar)', code: wrap('$log.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on LOG', code: wrap('LOG.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on appLog', code: wrap('appLog.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on appLOG', code: wrap('appLOG.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on api_log', code: wrap('api_log.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on this.logger', code: wrap('this.logger.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: '.error on LOGGER', code: wrap('LOGGER.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'super.log renders as super.log in the message', code: 'class A extends B { m() { try { x() } catch (err) { super.log(err) } } }', errors: [{ messageId: 'onlyLoggedByLogger', data: { callee: 'super.log' } }] },
      { name: '.error on log itself', code: wrap('log.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger' }] },
      { name: 'req.log.error renders as log.error', code: wrap('req.log.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger', data: { callee: 'log.error' } }] },
      { name: 'this.logger.error renders as logger.error', code: wrap('this.logger.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger', data: { callee: 'logger.error' } }] },
      { name: 'ctx.log.error renders as log.error', code: wrap('ctx.log.error(err)'), errors: [{ messageId: 'onlyLoggedByLogger', data: { callee: 'log.error' } }] },
      { name: '4.0: logger then continue', code: wrap('logger.warn({ err }); continue'), errors: [{ messageId: 'loggedThenDroppedByLogger', data: { callee: 'logger.warn' } }] },
      { name: '4.0: logger then break', code: wrap('d.warn(err); break'), errors: [{ messageId: 'loggedThenDroppedByLogger' }] },
      { name: '4.0: logger then counter', code: wrap('d.warn(err); failed++'), errors: [{ messageId: 'loggedThenDroppedByLogger' }] },
      { name: '4.0: logger then flag', code: wrap('log.error(err); failed = true'), errors: [{ messageId: 'loggedThenDroppedByLogger' }] },
      { name: '4.0: logger then return null', code: wrap('d.warn(err); return null'), errors: [{ messageId: 'loggedThenDroppedByLogger' }] },
      { name: '4.0: awaited logger then continue', code: wrap('await logger.warn({ err }); continue'), errors: [{ messageId: 'loggedThenDroppedByLogger' }] },
      { name: '4.0: console then logger then continue', code: wrap('console.warn(err); d.warn(err); continue'), errors: [{ messageId: 'loggedThenDroppedByLogger' }] },
      { name: '4.0: console then continue keeps the console message', code: wrap('console.warn(err); continue'), errors: [{ messageId: 'loggedThenDropped' }] },
      { name: 'd.log keeps its two segments', code: wrap('d.log(err)'), errors: [{ messageId: 'onlyLoggedByLogger', data: { callee: 'd.log' } }] },
      { name: 'this.log keeps this', code: wrap('this.log(err)'), errors: [{ messageId: 'onlyLoggedByLogger', data: { callee: 'this.log' } }] },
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
      { name: '.catch(err => toast.error(...)) surfaces to the user', code: promiseWrap('catch(err => toast.error(err.message))') },
      { name: '.catch block with notify.error', code: promiseWrap('catch(err => { notify.error(err) })') },
      { name: '.catch(err => observer.error(err)) is a hand-off', code: promiseWrap('catch(err => observer.error(err))') },
      { name: '.catch(err => controller.error(err))', code: promiseWrap('catch(err => { controller.error(err) })') },
      { name: '.then(ok, err => reject(err))', code: promiseWrap('then(ok, err => reject(err))') },
      { name: '.then(ok, err => observer.error(err))', code: promiseWrap('then(ok, err => observer.error(err))') },
      { name: '.then(onlyOneArg) is not a rejection handler', code: promiseWrap('then(r => d.log(r))') },
      { name: 'Cypress .then(options, fn): first argument is an options object', code: promiseWrap('then({ timeout: 1 }, el => cy.log(el.text()))') },
      { name: '.then(ok, rethrow)', code: promiseWrap('then(ok, err => { d.log(err); throw err })') },
      { name: '4.0: .catch(handleError) is not a logger', code: promiseWrap('catch(handleError)') },
      { name: '4.0: .catch(this.handleError)', code: promiseWrap('catch(this.handleError)') },
      { name: '4.0: .catch(toast.error) is a notifier', code: promiseWrap('catch(toast.error)') },
      { name: '4.0: .catch(observer.error) is a hand-off', code: promiseWrap('catch(observer.error)') },
      { name: '4.0: .catch(this.error)', code: promiseWrap('catch(this.error)') },
      { name: '4.0: .catch(dialog.error) log inside a word', code: promiseWrap('catch(dialog.error)') },
      { name: '4.0: .catch(logError) is not logger-shaped', code: promiseWrap('catch(logError)') },
      { name: '4.0: .catch(d["log"]) computed', code: promiseWrap('catch(d["log"])') },
      { name: '4.0: .then(console.log) as the success callback only', code: promiseWrap('then(console.log)') },
      { name: '4.0: Cypress .then(options, console.log)', code: promiseWrap('then({ timeout: 1 }, console.log)') },
    ],
    invalid: [
      { name: '4.0: .catch(console.error)', code: promiseWrap('catch(console.error)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'console.error' } }] },
      { name: '4.0: .catch(logger.error)', code: promiseWrap('catch(logger.error)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'logger.error' } }] },
      { name: '4.0: .then(ok, log.warn)', code: promiseWrap('then(ok, log.warn)'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'log.warn' } }] },
      { name: '4.0: .catch(this.log.error)', code: promiseWrap('catch(this.log.error)'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: '4.0: .catch(d.warn)', code: promiseWrap('catch(d.warn)'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: '4.0: .then(undefined, console.warn)', code: promiseWrap('then(undefined, console.warn)'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: 'promise handler message data uses the readable logger name', code: promiseWrap('catch(err => req.log.error(err))'), errors: [{ messageId: 'promiseOnlyLogged', data: { callee: 'log.error' } }] },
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
      { name: '.then(ok, onErr) second argument that only logs', code: promiseWrap('then(ok, err => d.log(err))'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: '.then(ok, function) block that only logs', code: promiseWrap('then(ok, function (err) { logger.error(err); return })'), errors: [{ messageId: 'promiseOnlyLogged' }] },
      { name: '.catch(err => logger.error(err))', code: promiseWrap('catch(err => logger.error(err))'), errors: [{ messageId: 'promiseOnlyLogged' }] },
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
      { name: 'toast.error surfaces err to the user, then literal', code: inCatch("toast.error(err.message); return 'failed'") },
      { name: 'message.error surfaces err, then literal', code: inCatch('message.error(err); return false') },
      { name: 'logger call whose result carries err into the return', code: inCatch('d.warn(err); return `failed: ${err.message}`') },
      { name: 'logger call then rethrow', code: inCatch('d.warn(err); throw err') },
      { name: 'non-zero number is an exit code: return 1', code: inCatch('return 1') },
      { name: 'return 2', code: inCatch('return 2') },
      { name: 'negative number return -1', code: inCatch('return -1') },
      { name: 'const bound to a non-zero number', code: inCatch('return EXIT_CODE', 'const EXIT_CODE = 2') },
      { name: 'concise .catch(() => 1)', code: inPromise('() => 1') },
      { name: 'imported SCREAMING_CASE constant is an exit code, not reported', code: inCatch('console.error(err); return EXIT_FAILURE', "import { EXIT_FAILURE } from './codes'") },
      { name: 'default-imported SCREAMING_CASE constant', code: inCatch('console.error(err); return EXIT_FAILURE', "import EXIT_FAILURE from './codes'") },
      { name: 'const bound to a negative number', code: inCatch('return EXIT_FAILURE', 'const EXIT_FAILURE = -1') },
      { name: 'const bound to a signed positive number', code: inCatch('return EXIT_FAILURE', 'const EXIT_FAILURE = +2') },
      { name: 'const bound to a negative BigInt', code: inCatch('return EXIT_FAILURE', 'const EXIT_FAILURE = -3n') },
      { name: 'destructured from require', code: inCatch('console.error(err); return EXIT_ERR', "const { EXIT_ERR } = require('./codes')") },
      { name: 'const from require member', code: inCatch('console.error(err); return EXIT_ERR', "const EXIT_ERR = require('./codes').EXIT_ERR") },
      { name: 'non-zero BigInt return 5n', code: inCatch('return 5n') },
      { name: 'negative BigInt return -5n', code: inCatch('return -5n') },
      { name: 'observer.error(err) hands the error off, then literal', code: inCatch("observer.error(err); return 'x'") },
      { name: 'this.error(err) then null', code: inCatch('this.error(err); return null') },
      { name: 'bare error(err) callback then literal', code: inCatch("error(err); return 'x'") },
      { name: '.then(ok, onErr) that hands off then returns literal', code: inPromise("err => { controller.error(err); return 'x' }").replace('p.catch(', 'p.then(ok, ') },
      { name: 'promise .catch with toast then literal', code: inPromise("err => { toast.error(err.message); return 'x' }") },
      { name: 'promise .catch returning object with err', code: inPromise('err => ({ error: err })') },
      { name: 'Cypress .then(options, fn) is not a rejection handler', code: inPromise("el => 'ok'").replace('p.catch(', "p.then({ timeout: 1 }, ") },
      { name: 'SCREAMING_CASE const from a member expression is an exit code', code: inCatch('console.error(err); return EXIT_FAILURE', 'const EXIT_FAILURE = codes.FAILURE') },
      { name: 'destructured SCREAMING_CASE with a numeric default', code: inCatch('console.error(err); return EXIT_FAILURE', 'const { EXIT_FAILURE = 1 } = opts') },
      { name: 'destructured and renamed with a negative default', code: inCatch('console.error(err); return EXIT_FAILURE', 'const { code: EXIT_FAILURE = -1 } = opts') },
    ],
    invalid: [
      { name: 'string literal', code: inCatch("return 'undecided'"), errors: [{ messageId: 'catchToBare', data: { value: "'undecided'" } }] },
      { name: 'err.message only reaches a logger, then the literal is returned', code: inCatch("d.warn(err.message); return 'undecided'"), errors: [{ messageId: 'catchToBare' }] },
      { name: 'injected logger then literal (same as console)', code: inCatch("d.warn(err); return 'x'"), errors: [{ messageId: 'catchToBare' }] },
      { name: 'logger.error then true', code: inCatch('logger.error(err); return true'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'this.log then null', code: inCatch('this.log(err); return null'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'promise .catch logger then literal', code: inPromise("err => { d.warn(err); return 'x' }"), errors: [{ messageId: 'promiseCatchToBare' }] },
      { name: 'true', code: inCatch('return true'), errors: [{ messageId: 'catchToBare', data: { value: 'true' } }] },
      { name: 'plain template literal', code: inCatch('return `none`'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'SCREAMING_CASE constant', code: inCatch('return FALLBACK'), errors: [{ messageId: 'catchToBare', data: { value: 'FALLBACK' } }] },
      { name: 'const bound to a literal', code: inCatch('return status', "const status = 'undecided'"), errors: [{ messageId: 'catchToBare', data: { value: 'status' } }] },
      { name: 'console log then literal (console never surfaces)', code: inCatch("console.error(err); return 'undecided'"), errors: [{ messageId: 'catchToBare' }] },
      { name: 'no err binding', code: 'function f() { try { risky() } catch { return "x" } }', errors: [{ messageId: 'catchToBare' }] },
      { name: 'promise .catch concise string', code: inPromise("() => 'undecided'"), errors: [{ messageId: 'promiseCatchToBare' }] },
      { name: 'promise .catch concise constant', code: inPromise('() => FALLBACK'), errors: [{ messageId: 'promiseCatchToBare' }] },
      { name: 'return 0n is reported like 0', code: inCatch('return 0n'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'non-imported SCREAMING_CASE identifier after console log is still reported', code: inCatch('console.error(err); return FALLBACK'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'const bound to signed zero stays reported', code: inCatch('return NONE', 'const NONE = -0'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'return 0 stays reported', code: inCatch('return 0'), errors: [{ messageId: 'catchToBare' }] },
      { name: 'logger on a name containing log: d.logger.error then literal', code: inCatch("d.logger.error(err); return 'x'"), errors: [{ messageId: 'catchToBare' }] },
      { name: 'ctx.log.error then false', code: inCatch('ctx.log.error(err); return false'), errors: [{ messageId: 'catchToBare' }] },
      { name: '.then(ok, onErr) returning a literal', code: inPromise("() => 'undecided'").replace('p.catch(', 'p.then(ok, '), errors: [{ messageId: 'promiseCatchToBare' }] },
      { name: '.then(ok, onErr) block with logger then literal', code: inPromise("err => { d.warn(err); return 'x' }").replace('p.catch(', 'p.then(ok, '), errors: [{ messageId: 'promiseCatchToBare' }] },
      { name: 'promise .catch block returning true', code: inPromise('err => { return true }'), errors: [{ messageId: 'promiseCatchToBare' }] },
    ],
  })
})
