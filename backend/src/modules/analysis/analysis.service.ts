
import { prisma } from '../../config/prisma.js'
import { githubApp } from '../../config/github-app.js'
import {
  analyzeSourceCode,
  detectSourceLanguage,
  type FileAnalysis,
} from './tree-sitter.service.js'
import { posix } from 'node:path'
import { isBuiltin } from 'node:module'

const MAX_FILES_TO_ANALYZE = 40
const MAX_FILE_SIZE_BYTES = 250 * 1024
const REQUEST_BATCH_SIZE = 5

const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.git',
  '.next',
  'vendor',
])

function resolveRelativeImport(
  importerPath: string,
  importSource: string,
  availablePaths: Set<string>
): string | null {
  // We currently resolve only relative imports.
  if (
    !importSource.startsWith('./') &&
    !importSource.startsWith('../')
  ) {
    return null
  }

  // Example:
  // importerPath: backend/routes/auth.routes.ts
  // importSource: ../controllers/auth.controller.js
  // result: backend/controllers/auth.controller.js

  const basePath = posix.normalize(
    posix.join(posix.dirname(importerPath), importSource)
  )

  // Prevent paths from escaping the repository root.
  if (basePath === '..' || basePath.startsWith('../')) {
    return null
  }

  const candidates: string[] = [basePath]

  const extension = posix.extname(basePath)
  const withoutExtension = extension
    ? basePath.slice(0, -extension.length)
    : basePath

  if (!extension) {
    // Extension omitted in the import.
    for (const ext of [
      '.js',
      '.jsx',
      '.ts',
      '.tsx',
      '.mjs',
      '.cjs',
      '.mts',
      '.cts',
    ]) {
      candidates.push(`${basePath}${ext}`)
    }

    // Directory imports can resolve to index files.
    for (const ext of [
      '.js',
      '.jsx',
      '.ts',
      '.tsx',
    ]) {
      candidates.push(`${basePath}/index${ext}`)
    }
  } else {
    // NodeNext TypeScript projects may use .js imports
    // that refer to .ts source files.
    if (['.js', '.mjs', '.cjs'].includes(extension)) {
      candidates.push(`${withoutExtension}.ts`)
      candidates.push(`${withoutExtension}.tsx`)
      candidates.push(`${withoutExtension}.mts`)
      candidates.push(`${withoutExtension}.cts`)
    }

    if (extension === '.jsx') {
      candidates.push(`${withoutExtension}.tsx`)
    }
  }

  return (
    candidates.find((candidate) =>
      availablePaths.has(candidate)
    ) ?? null
  )
}

function buildDependencyGraph(
  analyzedFiles: FileAnalysis[],
  allSourcePaths: string[]
) {
  const availablePaths = new Set(allSourcePaths)

  const analyzedPaths = new Set(
    analyzedFiles.map((file) => file.path)
  )

  const nodes = allSourcePaths.map((filePath) => ({
    id: filePath,
    path: filePath,
    analyzed: analyzedPaths.has(filePath),
  }))

  const edges: {
    from: string
    to: string
    line: number
    kind: string
  }[] = []

  const externalImports: {
    from: string
    source: string
    line: number
    kind: string
  }[] = []

  const unresolvedImports: {
    from: string
    source: string
    line: number
    reason: string
  }[] = []

  const nodeBuiltins: {
  from: string
  source: string
  line: number
  kind: string
}[] = []

  for (const file of analyzedFiles) {
    for (const dependency of file.imports) {
      const isRelative =
        dependency.source.startsWith('./') ||
        dependency.source.startsWith('../')

      if (isRelative) {
        const target = resolveRelativeImport(
          file.path,
          dependency.source,
          availablePaths
        )

        if (target) {
          edges.push({
            from: file.path,
            to: target,
            line: dependency.line,
            kind: dependency.kind,
          })
        } else {
          unresolvedImports.push({
            from: file.path,
            source: dependency.source,
            line: dependency.line,
            reason: 'Relative source file not found',
          })
        }
      } else if (
        dependency.source.startsWith('@/') ||
        dependency.source.startsWith('~/')
      ) {
        // These may be internal aliases configured in
        // tsconfig.json or the bundler configuration.
        unresolvedImports.push({
          from: file.path,
          source: dependency.source,
          line: dependency.line,
          reason: 'Path alias resolution not implemented yet',
        })
      } else if (isBuiltin(dependency.source)) {
  nodeBuiltins.push({
    from: file.path,
    source: dependency.source,
    line: dependency.line,
    kind: dependency.kind,
  })
} else {
  externalImports.push({
    from: file.path,
    source: dependency.source,
    line: dependency.line,
    kind: dependency.kind,
  })
}
    }
  }

  return {
    nodes,
    edges,
    externalImports,
    nodeBuiltins,
    unresolvedImports,
  }
}

export async function analyzeRepository(
  userId: string,
  repositoryId: string
) {
  // 1. Find the repository and verify ownership.
  const repository = await prisma.repository.findFirst({
    where: {
      id: repositoryId,
      installation: {
        is: {
          userId,
        },
      },
    },
    select: {
      id: true,
      name: true,
      fullName: true,
      ownerLogin: true,
      defaultBranch: true,
      installation: {
        select: {
          githubInstallationId: true,
        },
      },
    },
  })

  if (!repository) {
    return null
  }

  // 2. Obtain the installation-authenticated GitHub client.
  const installationId = Number(
    repository.installation.githubInstallationId
  )

  if (!Number.isSafeInteger(installationId)) {
    throw new Error('Invalid GitHub installation ID')
  }

  const octokit =
    await githubApp.getInstallationOctokit(installationId)

  // 3. Retrieve the repository's complete file tree.
  const { data: treeData } = await octokit.request(
    'GET /repos/{owner}/{repo}/git/trees/{tree_sha}',
    {
      owner: repository.ownerLogin,
      repo: repository.name,
      tree_sha: repository.defaultBranch,
      recursive: '1',
    }
  )

  // 4. Keep only files containing supported source code.
  const candidates = treeData.tree.filter((entry) => {
    if (entry.type !== 'blob' || !entry.path) {
      return false
    }

    if (!detectSourceLanguage(entry.path)) {
      return false
    }

    const pathSegments = entry.path.split('/')

    if (
      pathSegments.some((segment) =>
        IGNORED_DIRECTORIES.has(segment)
      )
    ) {
      return false
    }

    if (
      entry.path.endsWith('.min.js') ||
      entry.path.endsWith('.map')
    ) {
      return false
    }

    return true
  })

  const oversizedFiles = candidates.filter(
    (entry) => (entry.size ?? 0) > MAX_FILE_SIZE_BYTES
  )

  const eligibleFiles = candidates.filter(
    (entry) => (entry.size ?? 0) <= MAX_FILE_SIZE_BYTES
  )

  // 5. Limit the first analysis to a manageable number of files.
  const selectedFiles = eligibleFiles.slice(
    0,
    MAX_FILES_TO_ANALYZE
  )

  const files: FileAnalysis[] = []
  const warnings: string[] = []

  if (oversizedFiles.length > 0) {
    warnings.push(
      `${oversizedFiles.length} large source files were skipped.`
    )
  }

  if (eligibleFiles.length > MAX_FILES_TO_ANALYZE) {
    warnings.push(
      `Only the first ${MAX_FILES_TO_ANALYZE} eligible source files were analyzed.`
    )
  }

  if (treeData.truncated) {
    warnings.push(
      'GitHub returned a truncated repository tree.'
    )
  }

  // 6. Fetch Git blobs in small batches to avoid
  //    sending too many concurrent requests.
  for (
    let index = 0;
    index < selectedFiles.length;
    index += REQUEST_BATCH_SIZE
  ) {
    const batch = selectedFiles.slice(
      index,
      index + REQUEST_BATCH_SIZE
    )

    const results = await Promise.all(
      batch.map(async (entry) => {
        try {
          const { data: blob } = await octokit.request(
            'GET /repos/{owner}/{repo}/git/blobs/{file_sha}',
            {
              owner: repository.ownerLogin,
              repo: repository.name,
              file_sha: entry.sha,
            }
          )

          if (blob.encoding !== 'base64') {
            warnings.push(`Unsupported encoding: ${entry.path}`)
            return null
          }

          // 7. Decode Base64 into bytes.
          const buffer = Buffer.from(
            blob.content.replace(/\s/g, ''),
            'base64'
          )

          // Skip binary files.
          if (buffer.includes(0)) {
            return null
          }

          let sourceCode: string

          try {
            sourceCode = new TextDecoder('utf-8', {
              fatal: true,
            }).decode(buffer)
          } catch {
            return null
          }

          // 8. Parse source code with Tree-sitter.
          return await analyzeSourceCode(
            entry.path,
            sourceCode
          )
        } catch (error) {
          console.error(
            `Failed to analyze ${entry.path}:`,
            error
          )

          warnings.push(
            `Could not analyze ${entry.path}.`
          )

          return null
        }
      })
    )

    for (const result of results) {
      if (result) {
        files.push(result)
      }
    }
  }

  const dependencyGraph = buildDependencyGraph(
  files,
  candidates.map((entry) => entry.path)
)

  // 9. Calculate repository-wide statistics.
  return {
  repository: {
    id: repository.id,
    name: repository.name,
    fullName: repository.fullName,
    defaultBranch: repository.defaultBranch,
  },

  summary: {
    sourceFilesFound: candidates.length,
    filesAnalyzed: files.length,
    filesSkipped: candidates.length - files.length,

    totalImports: files.reduce(
      (sum, file) => sum + file.imports.length,
      0
    ),

    totalFunctions: files.reduce(
      (sum, file) =>
        sum +
        file.symbols.filter(
          (symbol) => symbol.kind === 'function'
        ).length,
      0
    ),

    totalClasses: files.reduce(
      (sum, file) =>
        sum +
        file.symbols.filter(
          (symbol) => symbol.kind === 'class'
        ).length,
      0
    ),

    totalExports: files.reduce(
      (sum, file) => sum + file.exports.length,
      0
    ),

    totalApiRoutes: files.reduce(
      (sum, file) => sum + file.apiRoutes.length,
      0
    ),

    totalInternalDependencies:
      dependencyGraph.edges.length,

    totalExternalDependencies:
      dependencyGraph.externalImports.length,

    totalNodeBuiltins: dependencyGraph.nodeBuiltins.length,
  },

  files,

  dependencyGraph,

  warnings,
}
}
