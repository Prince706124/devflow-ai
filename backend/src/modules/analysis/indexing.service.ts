
import { prisma } from '../../config/prisma.js'
import { githubApp } from '../../config/github-app.js'
import { createHash } from 'node:crypto'
import { embed } from './retrieval.service.js'
import { env } from '../../config/env.js'

import {
  analyzeSourceCode,
  detectSourceLanguage,
} from './tree-sitter.service.js'

import type {
  SourceLanguage,
} from './tree-sitter.service.js'

const MAX_FILES_TO_INDEX = 200
const MAX_FILE_SIZE = 250 * 1024
const BATCH_SIZE = 5

const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.git',
  '.next',
  'vendor',
])

interface IndexedFile {
  repositoryId: string
  path: string
  sha: string
  language: SourceLanguage
  content: string
  lineCount: number
  symbols: string[]
  analysisJson: string
  chunks: PendingCodeChunk[]
}

interface PendingCodeChunk {
  symbolName: string
  symbolKind: string
  startLine: number
  endLine: number
  content: string
  chunkHash: string
}

function extractCodeChunks(
  filePath: string,
  sourceCode: string,
  symbols: {
    name: string
    kind: string
    startLine: number
    endLine: number
  }[]
): PendingCodeChunk[] {
  const lines = sourceCode.split(/\r\n|\r|\n/)

  const extracted: PendingCodeChunk[] = []

  for (const symbol of symbols) {
    const startLine = Math.max(1, symbol.startLine)
    const endLine = Math.min(lines.length, symbol.endLine)

    if (endLine < startLine) {
      continue
    }

    const content = lines
      .slice(startLine - 1, endLine)
      .join('\n')

    if (!content.trim()) {
      continue
    }

    // Hash the identity and content of this particular chunk.
    const chunkHash = createHash('sha256')
      .update([
        env.OPENAI_EMBEDDING_MODEL,
        filePath,
        symbol.kind,
        symbol.name,
        startLine,
        endLine,
        content,
      ].join('\0'))
      .digest('hex')

    extracted.push({
      symbolName: symbol.name,
      symbolKind: symbol.kind,
      startLine,
      endLine,
      content,
      chunkHash,
    })
  }

  // If Tree-sitter finds no named symbols, retain a
  // file-level chunk so the source doesn't disappear
  // from retrieval completely.
  if (extracted.length === 0 && sourceCode.trim()) {
    const content = sourceCode
    const chunkHash = createHash('sha256')
      .update(`${env.OPENAI_EMBEDDING_MODEL}\0${filePath}\0file\0${content}`)
      .digest('hex')

    extracted.push({
      symbolName: filePath.split('/').pop() ?? filePath,
      symbolKind: 'file',
      startLine: 1,
      endLine: lines.length,
      content,
      chunkHash,
    })
  }

  return extracted
}

export const indexVersion = (treeSha: string) =>
  `${env.OPENAI_EMBEDDING_MODEL}:${treeSha}`

export async function indexRepository(
  userId: string,
  repositoryId: string
) {
  // 1. Retrieve the repository and verify ownership.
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

  // 2. Create the authenticated GitHub client.
  const installationId = Number(
    repository.installation.githubInstallationId
  )

  if (!Number.isSafeInteger(installationId)) {
    throw new Error('Invalid GitHub installation ID')
  }

  const octokit =
    await githubApp.getInstallationOctokit(installationId)

  // 3. Fetch the latest repository tree.
  const { data: treeData } = await octokit.request(
    'GET /repos/{owner}/{repo}/git/trees/{tree_sha}',
    {
      owner: repository.ownerLogin,
      repo: repository.name,
      tree_sha: repository.defaultBranch,
      recursive: '1',
    }
  )

  // 4. Filter supported source files.
  const candidates: {
    path: string
    sha: string
    size: number
    language: SourceLanguage
  }[] = []

  for (const entry of treeData.tree) {
    if (
      entry.type !== 'blob' ||
      typeof entry.path !== 'string' ||
      typeof entry.sha !== 'string'
    ) {
      continue
    }

    const language = detectSourceLanguage(entry.path)

    if (!language) {
      continue
    }

    if (
      entry.path
        .split('/')
        .some((part) => IGNORED_DIRECTORIES.has(part))
    ) {
      continue
    }

    if (
      entry.path.endsWith('.min.js') ||
      entry.path.endsWith('.map')
    ) {
      continue
    }

    const size = entry.size ?? 0

    if (size > MAX_FILE_SIZE) {
      continue
    }

    candidates.push({
      path: entry.path,
      sha: entry.sha,
      size,
      language,
    })
  }

  // 5. Limit the first indexing operation.
  const selectedFiles = candidates.slice(
    0,
    MAX_FILES_TO_INDEX
  )

  const indexedFiles: IndexedFile[] = []
  const warnings: string[] = []

  if (treeData.truncated) {
    warnings.push('GitHub returned a truncated file tree.')
  }

  if (candidates.length > MAX_FILES_TO_INDEX) {
    warnings.push(
      `Only the first ${MAX_FILES_TO_INDEX} source files were indexed.`
    )
  }

  // 6. Retrieve and analyze source files in batches.
  for (
    let index = 0;
    index < selectedFiles.length;
    index += BATCH_SIZE
  ) {
    const batch = selectedFiles.slice(
      index,
      index + BATCH_SIZE
    )

    const results = await Promise.all(
      batch.map(async (file) => {
        try {
          const { data: blob } = await octokit.request(
            'GET /repos/{owner}/{repo}/git/blobs/{file_sha}',
            {
              owner: repository.ownerLogin,
              repo: repository.name,
              file_sha: file.sha,
            }
          )

          if (blob.encoding !== 'base64') {
            return null
          }

          const buffer = Buffer.from(
            blob.content.replace(/\s/g, ''),
            'base64'
          )

          // Ignore binary files.
          if (buffer.includes(0)) {
            return null
          }

          let content: string

          try {
            content = new TextDecoder('utf-8', {
              fatal: true,
            }).decode(buffer)
          } catch {
            return null
          }

          const analysis = await analyzeSourceCode(
            file.path,
            content
          )

          if (!analysis) {
            return null
          }
          const chunks = extractCodeChunks(
                file.path,
                content,
                analysis.symbols
            )

          return {
            repositoryId: repository.id,
            path: file.path,
            sha: file.sha,
            language: file.language,
            content,
            lineCount: analysis.lineCount,

            symbols: analysis.symbols.map(
                (symbol) => symbol.name
            ),

            analysisJson: JSON.stringify(analysis),

            chunks,
            } satisfies IndexedFile
        } catch (error) {
          console.error(
            `Indexing failed for ${file.path}:`,
            error
          )

          warnings.push(
            `Could not index ${file.path}.`
          )

          return null
        }
      })
    )

    for (const result of results) {
      if (result) {
        indexedFiles.push(result)
      }
    }
  }

  // Don't replace a previous valid index if every attempted
  // file failed to download or parse.
  if (
    selectedFiles.length > 0 &&
    indexedFiles.length === 0
  ) {
    throw new Error(
      'No source files could be indexed. Previous index was preserved.'
    )
  }

  // Embed outside the transaction (slow on CPU). Unchanged chunks keep
  // their stored vector, so re-indexing only embeds what changed.
  const stored = await prisma.$queryRaw<{ chunkHash: string; embedding: string }[]>`
    SELECT "chunkHash", "embedding"::text AS "embedding" FROM "CodeChunk"
    WHERE "repositoryId" = ${repository.id} AND "embedding" IS NOT NULL`
  const vectorByHash = new Map(
    stored.map((row) => [row.chunkHash, row.embedding])
  )

  const missing = indexedFiles.flatMap((file) =>
    file.chunks
      .filter((chunk) => !vectorByHash.has(chunk.chunkHash))
      .map((chunk) => ({
        hash: chunk.chunkHash,
        text: `${file.path} ${chunk.symbolName}\n${chunk.content}`,
      }))
  )

  try {
    const vectors = await embed(
      missing.map((item) => item.text),
      'search_document'
    )

    missing.forEach((item, index) =>
      vectorByHash.set(item.hash, JSON.stringify(vectors[index]))
    )
  } catch (error) {
    console.error('Embedding failed:', error)
    warnings.push(
      'Embeddings could not be generated; new code is searchable by keywords only.'
    )
  }

  // 7. Persist the new snapshot atomically.
  // Previous files are replaced only when the complete
  // indexing batch has finished successfully.
  await prisma.$transaction(
  async (tx) => {
    // 1. Delete the old file index.
    // Related CodeChunk rows are deleted through
    // onDelete: Cascade.
    await tx.repositoryFile.deleteMany({
      where: {
        repositoryId: repository.id,
      },
    })

    // 2. Save complete source files.
    await tx.repositoryFile.createMany({
      data: indexedFiles.map(({ chunks, ...file }) => file),
    })

    // 3. Retrieve their newly generated database IDs.
    const savedFiles = await tx.repositoryFile.findMany({
      where: {
        repositoryId: repository.id,
      },
      select: {
        id: true,
        path: true,
      },
    })

    const fileIdByPath = new Map(
      savedFiles.map((file) => [file.path, file.id])
    )

    // 4. Connect every code chunk to its parent file.
    const chunkRecords = indexedFiles.flatMap((file) => {
      const repositoryFileId = fileIdByPath.get(file.path)

      if (!repositoryFileId) {
        throw new Error(
          `Unable to find saved file: ${file.path}`
        )
      }

      return file.chunks.map((chunk) => ({
        repositoryId: repository.id,
        repositoryFileId,
        ...chunk,
      }))
    })

    // 5. Bulk-insert the extracted chunks.
    if (chunkRecords.length > 0) {
      await tx.codeChunk.createMany({
        data: chunkRecords,
      })
    }

    // Prisma can't write vector columns, so set them with one SQL update.
    const embeddings = chunkRecords.flatMap((chunk) => {
      const embedding = vectorByHash.get(chunk.chunkHash)
      return embedding ? [{ hash: chunk.chunkHash, embedding }] : []
    })

    for (let start = 0; start < embeddings.length; start += 200) {
      const batch = embeddings.slice(start, start + 200)

      await tx.$executeRaw`
        UPDATE "CodeChunk" AS c SET "embedding" = v."embedding"::vector
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS v("hash" text, "embedding" text)
        WHERE c."repositoryId" = ${repository.id} AND c."chunkHash" = v."hash"`
    }

    // 6. Update the repository's indexing metadata.
    await tx.repository.update({
      where: {
        id: repository.id,
      },
      data: {
        lastIndexedAt: new Date(),
        lastIndexedTreeSha: indexVersion(treeData.sha),
      },
    })
  },
  {
    maxWait: 10000,
    timeout: 90000,
  }
)

  // 8. Return indexing information.
  return {
    repository: repository.fullName,
    treeSha: treeData.sha,

    sourceFilesFound: candidates.length,
    indexedFiles: indexedFiles.length,
    failedOrSkipped:
      candidates.length - indexedFiles.length,
    
      chunksIndexed: indexedFiles.reduce(
  (total, file) => total + file.chunks.length,
  0
),

    warnings,
    indexedAt: new Date().toISOString(),
  }
}
