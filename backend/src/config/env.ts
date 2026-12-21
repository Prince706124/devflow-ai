
import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),

    DATABASE_URL: z.string().url(),

  PORT: z.coerce
    .number()
    .int()
    .positive()
    .default(4000),

  FRONTEND_URL: z
    .string()
    .url()
    .default('http://localhost:5173'),

    GITHUB_CLIENT_ID: z.string().min(1),

GITHUB_CLIENT_SECRET: z.string().min(1),

GITHUB_CALLBACK_URL: z.string().url(),

AUTH_COOKIE_SECRET: z.string().min(32),

GITHUB_APP_ID: z.coerce.number().int().positive(),

GITHUB_APP_SLUG: z.string().min(1),

GITHUB_APP_PRIVATE_KEY_PATH: z.string().min(1),

// Any OpenAI-compatible API. The defaults are Google Gemini's free tier.
OPENAI_API_KEY: z.string().min(1).default('add-your-gemini-key'),

OPENAI_BASE_URL: z.string()
  .url()
  .default('https://generativelanguage.googleapis.com/v1beta/openai/'),

OPENAI_MODEL: z.string().default('gemini-3.5-flash-lite'),

GITHUB_WEBHOOK_SECRET: z.string().min(16).optional(),

SANDBOX_IMAGE: z.string().default('node:22-alpine'),

// Source code characters per prompt. Lower it for providers with small
// per-minute token limits.
LLM_CONTEXT_CHARS: z.coerce.number().int().min(4000).default(40_000),

// Embeddings follow the chat provider unless set separately.
EMBEDDING_BASE_URL: z.string().url().optional(),

EMBEDDING_API_KEY: z.string().optional(),

OPENAI_EMBEDDING_MODEL: z.string().optional(),

})

const parsed = envSchema.parse(process.env)
const embeddingBaseUrl = parsed.EMBEDDING_BASE_URL ?? parsed.OPENAI_BASE_URL

export const env = {
  ...parsed,
  EMBEDDING_BASE_URL: embeddingBaseUrl,
  EMBEDDING_API_KEY: parsed.EMBEDDING_API_KEY ?? parsed.OPENAI_API_KEY,
  OPENAI_EMBEDDING_MODEL:
    parsed.OPENAI_EMBEDDING_MODEL ??
    (embeddingBaseUrl.includes('googleapis') ? 'gemini-embedding-2' : 'nomic-embed-text'),
}
