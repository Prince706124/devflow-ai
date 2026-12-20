
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Language, Parser } from 'web-tree-sitter'

export type SourceLanguage =
  | 'javascript'
  | 'typescript'
  | 'tsx'

interface SyntaxNodeLike {
  type: string
  text: string
  childCount: number
  startPosition: { row: number }
  endPosition: { row: number }
  child(index: number): SyntaxNodeLike | null
  childForFieldName(name: string): SyntaxNodeLike | null
}

export interface CodeImport {
  source: string
  kind: 'esm' | 'commonjs' | 'dynamic'
  line: number
}

export interface CodeSymbol {
  name: string
  kind: 'function' | 'method' | 'class'
  startLine: number
  endLine: number
}

export interface CodeExport {
  startLine: number
  endLine: number
  statement: string
}

export interface ApiRoute {
  method: string
  path: string
  startLine: number
}

export interface FileAnalysis {
  path: string
  language: SourceLanguage
  lineCount: number
  imports: CodeImport[]
  symbols: CodeSymbol[]
  exports: CodeExport[]
  apiRoutes: ApiRoute[]
}

const grammarDirectory = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../grammars'
)

const grammarFiles: Record<SourceLanguage, string> = {
  javascript: 'tree-sitter-javascript.wasm',
  typescript: 'tree-sitter-typescript.wasm',
  tsx: 'tree-sitter-tsx.wasm',
}

let parserInitialization: Promise<void> | null = null

const languagePromises = new Map<
  SourceLanguage,
  Promise<Language>
>()

async function loadLanguage(
  language: SourceLanguage
): Promise<Language> {
  if (!parserInitialization) {
    parserInitialization = Parser.init()
  }

  await parserInitialization

  let languagePromise = languagePromises.get(language)

  if (!languagePromise) {
    const grammarPath = resolve(
      grammarDirectory,
      grammarFiles[language]
    )

    languagePromise = Language.load(grammarPath)
    languagePromises.set(language, languagePromise)
  }

  return languagePromise
}

export function detectSourceLanguage(
  filePath: string
): SourceLanguage | null {
  const extension = filePath.split('.').pop()?.toLowerCase()

  if (['js', 'jsx', 'mjs', 'cjs'].includes(extension ?? '')) {
    return 'javascript'
  }

  if (['ts', 'mts', 'cts'].includes(extension ?? '')) {
    return 'typescript'
  }

  if (['tsx'].includes(extension ?? '')) {
    return 'tsx'
  }

  return null
}

function getModuleSource(text: string): string | null {
  const match = text.match(
    /\bfrom\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/
  )

  return match?.[1] ?? match?.[2] ?? null
}

function getFirstString(text: string): string | null {
  const match = text.match(/['"]([^'"]+)['"]/)
  return match?.[1] ?? null
}

export async function analyzeSourceCode(
  filePath: string,
  sourceCode: string
): Promise<FileAnalysis | null> {
  const languageName = detectSourceLanguage(filePath)

  if (!languageName) {
    return null
  }

  const language = await loadLanguage(languageName)
  const parser = new Parser()

  const imports: CodeImport[] = []
  const symbols: CodeSymbol[] = []
  const exports: CodeExport[] = []
  const apiRoutes: ApiRoute[] = []

  try {
    parser.setLanguage(language)

    const tree = parser.parse(sourceCode)

    if (!tree) {
      throw new Error(`Unable to parse ${filePath}`)
    }

    try {
      const root = tree.rootNode as unknown as SyntaxNodeLike

      function visit(node: SyntaxNodeLike): void {
        const startLine = node.startPosition.row + 1
        const endLine = node.endPosition.row + 1

        // ESM imports: import x from './file.js'
        if (node.type === 'import_statement') {
          const source = getModuleSource(node.text)

          if (source) {
            imports.push({
              source,
              kind: 'esm',
              line: startLine,
            })
          }
        }

        // CommonJS and dynamic imports.
        if (node.type === 'call_expression') {
          const functionName =
            node.childForFieldName('function')?.text

          if (functionName === 'require') {
            const source = getFirstString(node.text)

            if (source) {
              imports.push({
                source,
                kind: 'commonjs',
                line: startLine,
              })
            }
          }

          if (functionName === 'import') {
            const source = getFirstString(node.text)

            if (source) {
              imports.push({
                source,
                kind: 'dynamic',
                line: startLine,
              })
            }
          }

          // Basic Express-style API route extraction.
          if (functionName) {
            const routeMatch = functionName.match(
              /^(?:app|router|server)\.(get|post|put|patch|delete|options|head|all|use)$/
            )

            if (routeMatch) {
              const pathMatch = node.text.match(
                /\(\s*(['"`])([^'"`]+)\1/
              )

              if (pathMatch) {
                apiRoutes.push({
                  method: routeMatch[1].toUpperCase(),
                  path: pathMatch[2],
                  startLine,
                })
              }
            }
          }
        }

        // Function declarations and class methods.
        if (
          ['function_declaration', 'generator_function_declaration']
            .includes(node.type)
        ) {
          const name = node.childForFieldName('name')?.text

          if (name) {
            symbols.push({
              name,
              kind: 'function',
              startLine,
              endLine,
            })
          }
        }

        if (node.type === 'method_definition') {
          const name = node.childForFieldName('name')?.text

          if (name) {
            symbols.push({
              name,
              kind: 'method',
              startLine,
              endLine,
            })
          }
        }

        if (node.type === 'class_declaration') {
          const name = node.childForFieldName('name')?.text

          if (name) {
            symbols.push({
              name,
              kind: 'class',
              startLine,
              endLine,
            })
          }
        }

        // Named arrow functions and function expressions:
        // const login = () => {}
        // const login = function () {}
        if (node.type === 'variable_declarator') {
          const value = node.childForFieldName('value')

          if (
            value &&
            ['arrow_function', 'function_expression'].includes(value.type)
          ) {
            const name = node.childForFieldName('name')?.text

            if (name) {
              symbols.push({
                name,
                kind: 'function',
                startLine: value.startPosition.row + 1,
                endLine: value.endPosition.row + 1,
              })
            }
          }
        }

        // Export statements.
        if (node.type === 'export_statement') {
          exports.push({
            startLine,
            endLine,
            statement: node.text.slice(0, 160),
          })
        }

        // Visit all child nodes recursively.
        for (let index = 0; index < node.childCount; index++) {
          const child = node.child(index)

          if (child) {
            visit(child)
          }
        }
      }

      visit(root)
    } finally {
      tree.delete()
    }
  } finally {
    parser.delete()
  }

  return {
    path: filePath,
    language: languageName,
    lineCount: sourceCode.split(/\r\n|\r|\n/).length,
    imports,
    symbols,
    exports,
    apiRoutes,
  }
}
