/** Shell comment stripping and awk string handling in the design-stage execution guard. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { awkViolation } from '../src/core/execution-find.ts'
import { bashViolation } from '../src/core/execution-guard.ts'

const scopes = ['docs/design/', 'docs/adr/']

await test('shell comments: inline/full-line comments are ignored; quoted # and real commands are preserved', () => {
  for (const command of ['ls docs # comment', 'cd docs # comment', 'echo "# title"', "grep '#foo' docs/adr/x.md", 'ls docs # $(node -e 1)', 'awk \'BEGIN{ printf "a->b: %d\\n", 1 }\' # note']) {
    assert.equal(bashViolation(command, scopes), undefined, command)
  }
  assert.match(bashViolation('# only comment', scopes) ?? '', /empty bash command/)
  assert.match(bashViolation('ls docs\n# comment\npython3 -c 1', scopes) ?? '', /command "python3" is not in the read-only allowlist/)
  assert.match(bashViolation('echo ok; python3 -c 1', scopes) ?? '', /command "python3"/)
})

await test('architect comment + awk arrow/arithmetic command is allowed while dangerous awk stays blocked', () => {
  const command = [
    'cd /Users/alfa/Documents/deepseek-harness/default-workspace',
    '# derived vs measured comparisons',
    'awk \'BEGIN{ printf "measured 330396->40992: %.2f%%, delta %d\\n", (330396-40992)/330396*100, 330396-40992; }\' 2>/dev/null || echo "awk blocked"',
    'echo $(( 330396 - 40992 ))',
  ].join('\n')
  assert.equal(bashViolation(command, scopes), undefined)
  assert.equal(awkViolation('awk \'BEGIN{ printf "a > b: %d\\n", 1 }\''), undefined)
  assert.match(awkViolation('awk \'{print > "/tmp/x"}\'') ?? '', /awk program is not read-only/)
  assert.match(awkViolation('awk \'BEGIN{system("node -e 1")}\'') ?? '', /awk program is not read-only/)
})
