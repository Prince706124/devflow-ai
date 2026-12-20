
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  Bot,
  FileCode2,
  Send,
  Sparkles,
} from 'lucide-react'

import { api } from '../../lib/api'

interface AskResponse {
  success: boolean
  data: {
    repository: string
    answer: string

    sources: {
      path: string
      symbolName: string
      symbolKind: string
      startLine: number
      endLine: number
    }[]

    chunksScanned: number
    chunksUsed: number
  }
}

export default function RepositoryAssistant() {
  const { repositoryId } = useParams()
  const navigate = useNavigate()

  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [sources, setSources] = useState<
    AskResponse['data']['sources']
  >([])
  const [chunksScanned, setChunksScanned] = useState(0)
const [chunksUsed, setChunksUsed] = useState(0)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleAsk(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!repositoryId || question.trim().length < 3) {
      return
    }

    try {
      setLoading(true)
      setError(null)
      setAnswer('')
      setSources([])

      const response = await api.post<AskResponse>(
        `/analysis/repositories/${repositoryId}/ask`,
        {
          question: question.trim(),
        }
      )

      const result = response.data.data

      setAnswer(result.answer)
      setSources(result.sources)
      setChunksScanned(result.chunksScanned)
setChunksUsed(result.chunksUsed)
    } catch (err) {
      console.error('Codebase question failed:', err)

      const apiError = err as {
        response?: {
          data?: {
            message?: string
          }
        }
      }

      setError(
        apiError.response?.data?.message ??
        'Unable to answer this question. Please try again.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <button
          onClick={() => navigate(`/repositories/${repositoryId}`)}
          className="mb-4 flex items-center gap-2 text-sm text-slate-400 hover:text-white"
        >
          <ArrowLeft size={16} />
          Back to repository
        </button>

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15">
            <Bot size={23} className="text-indigo-400" />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-white">
              Codebase Assistant
            </h2>

            <p className="mt-1 text-sm text-slate-400">
              Ask questions about your repository's source code.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <div className="mb-5 flex items-center gap-2">
          <Sparkles size={17} className="text-indigo-400" />

          <h3 className="font-semibold text-white">
            Ask your codebase
          </h3>
        </div>

        <form onSubmit={handleAsk}>
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Example: Explain what backend/server.js does..."
            rows={4}
            maxLength={2000}
            className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 p-4 text-sm text-white outline-none placeholder:text-slate-500 focus:border-indigo-500"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Answers are grounded in retrieved repository files.
            </p>

            <button
              type="submit"
              disabled={loading || question.trim().length < 3}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                'Analyzing...'
              ) : (
                <>
                  <Send size={15} />
                  Ask DevFlow
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center">
          <Bot size={28} className="mx-auto mb-3 text-indigo-400" />

          <p className="font-medium text-white">
            Understanding your codebase...
          </p>

          <p className="mt-2 text-sm text-slate-400">
            Retrieving source files and generating an answer.
          </p>
        </div>
      )}

      {answer && !loading && (
        <>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
            <div className="mb-5 flex items-center gap-2 border-b border-slate-800 pb-4">
              <Bot size={19} className="text-indigo-400" />

              <h3 className="font-semibold text-white">
                DevFlow's answer
              </h3>
            </div>

            <div className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-300">
              {answer}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold text-white">
                Retrieved source files
              </h3>

              <span className="text-xs text-slate-500">
  Scanned {chunksScanned} chunks · Used {chunksUsed} chunks
</span>
            </div>

            <div className="mt-4 space-y-2">
  {sources.map((source, index) => (
    <div
      key={`${source.path}-${source.startLine}-${index}`}
      className="rounded-lg bg-slate-950 p-3"
    >
      <div className="flex items-center gap-3">
        <FileCode2
          size={17}
          className="shrink-0 text-indigo-400"
        />

        <div className="min-w-0">
          <p className="break-all text-sm text-slate-200">
            {source.path}
          </p>

          <p className="mt-1 text-xs text-slate-400">
            {source.symbolKind}: {source.symbolName}
          </p>

          <p className="mt-1 text-xs text-indigo-400">
            Lines {source.startLine}–{source.endLine}
          </p>
        </div>
      </div>
    </div>
  ))}
</div>
          </div>
        </>
      )}
    </div>
  )
}
