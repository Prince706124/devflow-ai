// The only place that knows the model provider. Any OpenAI-compatible server
// works by changing the OPENAI_* variables.
import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'

import { env } from './env.js'

const connection = {
  apiKey: env.OPENAI_API_KEY,
  configuration: { baseURL: env.OPENAI_BASE_URL },
}

export const chatModel = new ChatOpenAI({
  ...connection,
  model: env.OPENAI_MODEL,
  temperature: 0.1,
  // Reasoning models spend part of this before answering.
  maxTokens: 8000,
})

export const embeddings = new OpenAIEmbeddings({
  apiKey: env.EMBEDDING_API_KEY,
  configuration: { baseURL: env.EMBEDDING_BASE_URL },
  model: env.OPENAI_EMBEDDING_MODEL,
  batchSize: 16,
  // Newlines carry meaning in code.
  stripNewLines: false,
  encodingFormat: 'float',
  // Gemini's default is larger than the vector(768) column.
  ...(env.OPENAI_EMBEDDING_MODEL.startsWith('gemini') ? { dimensions: 768 } : {}),
})
