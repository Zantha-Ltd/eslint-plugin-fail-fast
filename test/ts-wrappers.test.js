/**
 * Kanban #7553: the TS wrappers (as, satisfies, non-null) that isStatusConstant
 * unwraps, exercised with the real TypeScript parser.
 */

const { test } = require('node:test')
const { RuleTester } = require('eslint')
const rule = require('../lib/rules/no-error-to-null')

const tester = new RuleTester({
  parser: require.resolve('@typescript-eslint/parser'),
  parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
})
const inCatch = (body, pre = '') => `${pre}\nfunction f() { try { risky() } catch (err) { ${body} } }`

test('no-error-to-null: TS wrappers around status constants', () => {
  tester.run('no-error-to-null', rule, {
    valid: [
      { name: 'const 1 as const is an exit code', code: inCatch('return EXIT_FAILURE', 'const EXIT_FAILURE = 1 as const') },
      { name: 'const -1 as const is an exit code', code: inCatch('return EXIT_FAILURE', 'const EXIT_FAILURE = -1 as const') },
      { name: 'const 2 satisfies number', code: inCatch('return EXIT_FAILURE', 'const EXIT_FAILURE = 2 satisfies number') },
      { name: 'member expression with non-null', code: inCatch('return EXIT_FAILURE', 'const EXIT_FAILURE = codes.FAILURE!') },
      { name: 'destructured default with as const', code: inCatch('return EXIT_FAILURE', 'const { EXIT_FAILURE = 1 as const } = opts') },
    ],
    invalid: [
      { name: "const bound to 'undecided' as const is still reported", code: inCatch('return status', "const status = 'undecided' as const"), errors: [{ messageId: 'catchToBare' }] },
      { name: 'const bound to a string satisfies string is still reported', code: inCatch('return status', "const status = 'undecided' satisfies string"), errors: [{ messageId: 'catchToBare' }] },
    ],
  })
})
