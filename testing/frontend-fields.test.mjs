import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

test('native form controls have a name or id', () => {
  const root = new URL('../frontend/src/', import.meta.url)
  const missing = []
  for (const file of readdirSync(root, { recursive: true }).filter(path => path.endsWith('.tsx'))) {
    const source = ts.createSourceFile(file, readFileSync(new URL(file, root), 'utf8'), ts.ScriptTarget.Latest)
    function visit(node) {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
          ['input', 'select', 'textarea'].includes(node.tagName.getText(source))) {
        const identified = node.attributes.properties.some(attr =>
          ts.isJsxAttribute(attr) && ['id', 'name'].includes(attr.name.getText(source)) &&
          attr.initializer && (!ts.isStringLiteral(attr.initializer) || attr.initializer.text.trim()))
        if (!identified) missing.push(file + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1))
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  assert.deepEqual(missing, [])
})
