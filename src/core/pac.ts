import { type Comment, type Expression, type Node, parse } from 'acorn'

function isEntry(node: Node | null | undefined) {
  return node?.type === 'Identifier' && 'name' in node && node.name === 'FindProxyForURL'
}

function mayBeSynchronousFunction(value: Expression | null | undefined) {
  if (!value) return false
  if (value.type === 'FunctionExpression' || value.type === 'ArrowFunctionExpression')
    return !value.async && !value.generator
  // Some PAC generators assign a function returned by a factory. Do not
  // evaluate dynamic expressions just to discover their runtime type.
  return ![
    'Literal',
    'ArrayExpression',
    'ObjectExpression',
    'TemplateLiteral',
    'ClassExpression',
  ].includes(value.type)
}

// Chrome accepts ASCII in pacScript.data. Preserve the original editor and
// backup text and mask non-ASCII characters only inside parsed comments.
function browserSource(source: string, comments: Comment[]) {
  const chunks: string[] = []
  let offset = 0
  for (const { start, end } of comments) {
    chunks.push(
      source.slice(offset, start),
      source
        .slice(start, end)
        .replace(/[\u0080-\uffff]/g, (c) => (c === '\u2028' || c === '\u2029' ? '\n' : ' ')),
    )
    offset = end
  }
  return chunks.join('') + source.slice(offset)
}

type CheckedPac = { data: string; error?: undefined } | { error: string; data?: undefined }

// Only inspect syntax. The extension never evaluates user code.
export function inspectPac(source: string): CheckedPac {
  if (new TextEncoder().encode(source).length > 1024 * 1024)
    return { error: 'PAC scripts can be up to 1 MB.' }
  try {
    const comments: Comment[] = []
    const program = parse(source, { ecmaVersion: 'latest', sourceType: 'script', onComment: comments })
    // Chrome looks up FindProxyForURL on the global object. A lexical
    // binding at the top level is not a property of that object.
    const lexicalEntry = program.body.some(
      (node) =>
        node.type === 'VariableDeclaration' &&
        node.kind !== 'var' &&
        node.declarations.some((d) => isEntry(d.id)),
    )
    const entry = program.body.some((node) => {
      if (node.type === 'FunctionDeclaration') return !node.async && !node.generator && isEntry(node.id)
      if (node.type === 'VariableDeclaration')
        return (
          node.kind === 'var' &&
          node.declarations.some((d) => isEntry(d.id) && mayBeSynchronousFunction(d.init))
        )
      if (node.type !== 'ExpressionStatement' || node.expression.type !== 'AssignmentExpression')
        return false
      const lhs = node.expression.left
      if (!mayBeSynchronousFunction(node.expression.right)) return false
      if (isEntry(lhs)) return !lexicalEntry
      if (lhs.type !== 'MemberExpression') return false
      const global =
        lhs.object.type === 'ThisExpression' ||
        (lhs.object.type === 'Identifier' && lhs.object.name === 'globalThis')
      return (
        global &&
        (lhs.computed
          ? lhs.property.type === 'Literal' && lhs.property.value === 'FindProxyForURL'
          : isEntry(lhs.property))
      )
    })
    if (!entry)
      return {
        error:
          'Define a synchronous function FindProxyForURL(url, host) at the top level. Chrome cannot use a let or const binding as the entry point.',
      }
    const data = /[\u0080-\uffff]/.test(source) ? browserSource(source, comments) : source
    if (/[\u0080-\uffff]/.test(data))
      return {
        error:
          'Chrome requires ASCII outside PAC comments. Use Punycode for international hostnames or Unicode escapes in strings.',
      }
    return { data }
  } catch (error) {
    const loc = (error as { loc?: { line: number; column: number } }).loc
    return {
      error: loc
        ? `PAC syntax error on line ${loc.line}, column ${loc.column + 1}.`
        : 'Could not parse the PAC script.',
    }
  }
}

export function pacProblem(source: string) {
  return inspectPac(source).error
}
