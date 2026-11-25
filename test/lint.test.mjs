import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

import { createDesignLint } from '@greglum/design-lint'

const button = '@example/ui#Button'
const rules = {
	'design-usage/max-label-length': 'error',
	'design-usage/max-primary-actions': 'error',
}
const policy = {
	labels: { [button]: { max: 5 } },
	actions: { [button]: { variantProp: 'variant', primaryVariant: 'main', defaultVariant: 'main' } },
	regions: { '@example/ui#Footer': { slot: 'children', actions: [button], max: 1 } },
}

test('rejects a malformed budget or missing action contract during setup', () => {
	assert.throws(
		() => createDesignLint({ labels: { [button]: { max: -1 } } }),
		/nonnegative integer/,
	)
	assert.throws(() => createDesignLint({ ...policy, actions: {} }), /no action contract/)
})

for (const engine of ['eslint', 'oxlint']) {
	test(`${engine} agrees on imports, visible static children, and both budgets`, () => {
		const dir = mkdtempSync(join(tmpdir(), 'design-usage-test-'))
		try {
			const plugin = new URL('../plugin.mjs', import.meta.url).href
			writeFileSync(
				join(dir, 'usage.mjs'),
				`
import { createDesignLint } from ${JSON.stringify(plugin)}
export default createDesignLint(${JSON.stringify(policy)})
`,
			)
			writeFileSync(
				join(dir, 'eslint.config.mjs'),
				`
import usage from './usage.mjs'
export default [{
  files: ['**/*.jsx'],
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
  plugins: { 'design-usage': usage },
  rules: ${JSON.stringify(rules)},
}]
`,
			)
			writeFileSync(
				join(dir, '.oxlintrc.json'),
				JSON.stringify({
					jsPlugins: [{ name: 'design-usage', specifier: './usage.mjs' }],
					rules,
				}),
			)
			writeFileSync(
				join(dir, 'example.jsx'),
				`
import * as UI from '@example/ui'
import { Button as Action } from '@example/ui'
export const Invalid = () => <>
  <Action>123456</Action>
  <Action>1&amp;345</Action>
  <Action>{'👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻'}</Action>
  <UI.Footer><Action>Accept</Action><div hidden={false}><Action>Send</Action></div></UI.Footer>
</>
export const Valid = () => <UI.Footer>
  <Action>Save</Action>
  <div hidden><Action>Hide</Action></div>
  <template><Action>Later</Action></template>
  <Action variant="quiet">Other</Action>
</UI.Footer>
export const Unrelated = ({ Action }) => <Action>Unrelated long label</Action>
`,
			)
			const bin = resolve(import.meta.dirname, '../node_modules/.bin', engine)
			const result = spawnSync(bin, ['--format', 'json', 'example.jsx'], {
				cwd: dir,
				encoding: 'utf8',
				timeout: 30_000,
			})
			assert.ifError(result.error)
			assert.equal(result.status, 1, result.stdout + result.stderr)
			const report = JSON.parse(result.stdout)
			const messages = engine === 'eslint' ? report[0].messages : report.diagnostics
			assert.deepEqual(
				messages.map(({ message }) => message).toSorted(),
				[
					'Button label has 6 characters (maximum 5). Shorten the action label.',
					'Button label has 6 characters (maximum 5). Shorten the action label.',
					'Footer has 2 primary actions (maximum 1). Keep the main action primary and use a secondary action style for the others.',
				].toSorted(),
			)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})
}
