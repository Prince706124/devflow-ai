// Hybrid retrieval shared by codebase Q&A and issue investigation.
import { prisma } from '../../config/prisma.js'
import { openai } from '../../config/openai.js'
import { env } from '../../config/env.js'

// Must match the vector(768) column in schema.prisma.
export const EMBEDDING_DIMENSIONS = 768

const MAX_SELECTED_CHUNKS = 8
const MAX_CHUNKS_PER_FILE = 3
const MAX_EMBEDDED_CHARS = 6_000
const EMBEDDING_BATCH_SIZE = 16
// Standard reciprocal-rank-fusion constant.
const RRF_K = 60

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'a', 'an', 'in', 'on', 'of', 'to', 'for', 'and', 'or',
  'how', 'what', 'where', 'which', 'this', 'that', 'does', 'do', 'why',
  'when', 'can', 'could', 'should', 'would', 'with', 'from', 'into', 'was',
  'were', 'not', 'have', 'has', 'had', 'explain', 'show', 'tell', 'me',
  'about', 'its', 'it', 'work', 'works', 'working', 'issue', 'bug', 'error',
  'please',
])

const ALIASES: Record<string, string[]> = {
  login: ['auth', 'authentication', 'password', 'session', 'token', 'credential'],
  authentication: ['auth', 'authenticate', 'login', 'logout', 'password', 'session', 'token'],
  authorization: ['auth', 'permission', 'role', 'access'],
  crash: ['exception', 'error', 'undefined', 'null', 'failure'],
  database: ['db', 'query', 'prisma', 'mongoose', 'model'],
  request: ['api', 'route', 'endpoint', 'controller', 'http'],
  payment: ['transaction', 'checkout', 'billing', 'invoice'],
}

function tokenize(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .match(/[a-z0-9_]+/g)
        ?.filter((word) => word.length > 2 && !STOP_WORDS.has(word)) ?? []
    ),
  ]
}

// nomic-embed-text expects a task prefix on documents and queries.
export async function embed(
  texts: string[],
  task: 'search_document' | 'search_query'
): Promise<number[][]> {
  const vectors: number[][] = []

  for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
    const { data } = await openai.embeddings.create({
      model: env.OPENAI_EMBEDDING_MODEL,
      input: texts
        .slice(start, start + EMBEDDING_BATCH_SIZE)
        .map((text) => `${task}: ${text.slice(0, MAX_EMBEDDED_CHARS)}`),
      encoding_format: 'float',
    })

    for (const item of data) {
      if (item.embedding.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
          `${env.OPENAI_EMBEDDING_MODEL} returned ${item.embedding.length} dimensions, expected ${EMBEDDING_DIMENSIONS}`
        )
      }

      vectors.push(item.embedding)
    }
  }

  return vectors
}

// Chunk ids ordered by cosine distance. Empty when semantic search is
// unavailable, so retrieval falls back to keywords.
async function semanticRanking(
  repositoryId: string,
  query: string
): Promise<string[]> {
  try {
    const [vector] = await embed([query], 'search_query')
    // shortcut: exact scan of one repository's chunks, add an HNSW
    // index when a repository has tens of thousands of chunks.
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "CodeChunk"
      WHERE "repositoryId" = ${repositoryId} AND "embedding" IS NOT NULL
      ORDER BY "embedding" <=> ${JSON.stringify(vector)}::vector
      LIMIT 30`

    return rows.map((row) => row.id)
  } catch (error) {
    console.error('Semantic search unavailable:', error)
    return []
  }
}

export async function retrieveChunks(repositoryId: string, query: string) {
  const storedChunks = await prisma.codeChunk.findMany({
    where: { repositoryId },
    select: {
      id: true,
      symbolName: true,
      symbolKind: true,
      startLine: true,
      endLine: true,
      content: true,
      repositoryFile: { select: { path: true } },
    },
  })

  const tokens = tokenize(query)
  const terms = new Set(tokens)

  for (const token of tokens) {
    for (const alias of ALIASES[token] ?? []) {
      terms.add(alias)
    }
  }

  const scored = storedChunks.map(({ repositoryFile, ...chunk }) => {
    const path = repositoryFile.path.toLowerCase()
    const symbol = chunk.symbolName.toLowerCase()
    const words = new Set(tokenize(chunk.content))
    let keywordScore = 0

    for (const term of terms) {
      if (path.includes(term)) keywordScore += 5
      if (symbol.includes(term)) keywordScore += 6
      if (words.has(term)) keywordScore += 1
    }

    return { ...chunk, path: repositoryFile.path, keywordScore }
  })

  const semanticIds =
    scored.length > 0 ? await semanticRanking(repositoryId, query) : []

  // Reciprocal rank fusion: combine the two orderings without
  // having to compare their unrelated score scales.
  const fused = new Map<string, number>()
  const addRanking = (ids: string[]) =>
    ids.forEach((id, rank) =>
      fused.set(id, (fused.get(id) ?? 0) + 1 / (RRF_K + rank))
    )

  const keywordIds = scored
    .filter((chunk) => chunk.keywordScore > 0)
    .sort((a, b) => b.keywordScore - a.keywordScore)
    .map((chunk) => chunk.id)

  addRanking(keywordIds)
  addRanking(semanticIds)

  const ranked = scored
    .filter((chunk) => fused.has(chunk.id))
    .sort((a, b) => fused.get(b.id)! - fused.get(a.id)!)

  const selected: typeof scored = []
  const perFile = new Map<string, number>()

  for (const chunk of ranked) {
    const count = perFile.get(chunk.path) ?? 0

    if (count >= MAX_CHUNKS_PER_FILE) continue

    selected.push(chunk)
    perFile.set(chunk.path, count + 1)

    if (selected.length >= MAX_SELECTED_CHUNKS) break
  }

  return {
    chunks: selected.length > 0 ? selected : scored.slice(0, 3),
    totalChunks: scored.length,
    keywordMatch: keywordIds.length > 0,
    semantic: semanticIds.length > 0,
  }
}
