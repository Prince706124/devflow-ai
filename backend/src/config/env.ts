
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

OPENAI_API_KEY: z.string().default('ollama'),

OPENAI_BASE_URL: z.string()
  .url()
  .default('http://localhost:11434/v1'),

OPENAI_MODEL: z.string()
  .default('qwen2.5-coder:7b-cpu'),

OPENAI_EMBEDDING_MODEL: z.string()
  .default('nomic-embed-text'),

})

export const env = envSchema.parse(process.env)
