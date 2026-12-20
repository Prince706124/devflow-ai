
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  Bug,
  FileCode2,
  Search,
  Sparkles,
} from 'lucide-react'

import { api } from '../../lib/api'

interface InvestigationResponse {
  success: boolean
  data: {
    mode: Mode
    title: string
    issue: {
      number: number
      title: string
      body: string
      state: string
      author: string
      labels: string[]
      htmlUrl: string
    } | null

    investigation: string

    sources: {
      path: string
      symbolName: string
      symbolKind: string
      startLine: number
      endLine: number
    }[]

    retrieval: {
      chunksScanned: number
      chunksUsed: number
      commentsRetrieved: number
      keywordMatch: boolean
    }
  }
}

type Mode = 'github_issue' | 'custom'

interface IssueSummary {
  number: number
  title: string
  state: string
  labels: string[]
  author: string
  commentCount: number
  updatedAt: string
}

const EMPTY_BUG = {
  title: '',
  description: '',
  expectedBehavior: '',
  actualBehavior: '',
  stackTrace: '',
}

const BUG_FIELDS = [
  { key: 'title', label: 'Bug title', rows: 1, max: 200, min: 3 },
  { key: 'description', label: 'Problem description', rows: 4, max: 5000, min: 10 },
  { key: 'expectedBehavior', label: 'Expected behavior', rows: 2, max: 2000, min: 0 },
  { key: 'actualBehavior', label: 'Actual behavior', rows: 2, max: 2000, min: 0 },
  { key: 'stackTrace', label: 'Error message or stack trace (optional)', rows: 5, max: 8000, min: 0 },
] as const

const INPUT_CLASS =
  'mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-indigo-500'

const BUTTON_CLASS =
  'flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50'

function errorMessage(error: unknown, fallback: string) {
  const apiError = error as { response?: { data?: { message?: string } } }

  return apiError.response?.data?.message ?? fallback
}

export default function IssueInvestigator() {
  const { repositoryId } = useParams()
  const navigate = useNavigate()

  const [mode, setMode] = useState<Mode>('github_issue')
  const [issues, setIssues] = useState<IssueSummary[] | null>(null)
  const [issuesTruncated, setIssuesTruncated] = useState(false)
  const [issuesError, setIssuesError] = useState<string | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [bug, setBug] = useState(EMPTY_BUG)
  const [result, setResult] =
    useState<InvestigationResponse['data'] | null>(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    api
      .get<{ data: { issues: IssueSummary[]; truncated: boolean } }>(
        `/analysis/repositories/${repositoryId}/issues`,
        { signal: controller.signal }
      )
      .then((response) => {
        setIssues(response.data.data.issues)
        setIssuesTruncated(response.data.data.truncated)
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setIssuesError(errorMessage(err, 'Unable to load GitHub issues.'))
        }
      })

    return () => controller.abort()
  }, [repositoryId])

  async function handleInvestigate(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (!repositoryId) return

    try {
      setLoading(true)
      setError(null)
      setResult(null)

      const response =
        await api.post<InvestigationResponse>(
          `/analysis/repositories/${repositoryId}/investigate`,
          mode === 'custom'
            ? { mode, ...bug }
            : { mode, issueNumber: selected }
        )

      setResult(response.data.data)
    } catch (err) {
      console.error('Investigation failed:', err)

      setError(
        errorMessage(err, 'Unable to investigate this bug. Please try again.')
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
            <Bug size={23} className="text-indigo-400" />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-white">
              Issue Investigator
            </h2>

            <p className="mt-1 text-sm text-slate-400">
              Investigate a GitHub issue or describe a bug yourself.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <div className="mb-4 flex flex-wrap gap-2">
          {(
            [
              ['github_issue', 'GitHub Issue'],
              ['custom', 'Custom Bug'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              disabled={loading}
              onClick={() => {
                setMode(value)
                setResult(null)
                setError(null)
              }}
              className={`rounded-xl px-4 py-2 text-sm font-medium ${
                mode === value
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleInvestigate} className="space-y-4">
          {mode === 'github_issue' ? (
            <>
              {issuesError ? (
                <p role="alert" className="text-sm text-red-400">
                  {issuesError}
                </p>
              ) : !issues ? (
                <p className="text-sm text-slate-400">Loading issues...</p>
              ) : issues.length === 0 ? (
                <p className="text-sm text-slate-400">
                  No GitHub issues found. Use Custom Bug instead.
                </p>
              ) : (
                <ul className="max-h-80 space-y-2 overflow-y-auto">
                  {issues.map((issue) => (
                    <li key={issue.number}>
                      <button
                        type="button"
                        aria-pressed={selected === issue.number}
                        disabled={loading}
                        onClick={() => setSelected(issue.number)}
                        className={`w-full rounded-xl border bg-slate-950 p-3 text-left ${
                          selected === issue.number
                            ? 'border-indigo-500'
                            : 'border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <span className="block break-words text-sm text-slate-200">
                          #{issue.number} {issue.title}
                        </span>

                        <span className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500">
                          <span
                            className={
                              issue.state === 'open'
                                ? 'text-emerald-400'
                                : 'text-purple-400'
                            }
                          >
                            {issue.state}
                          </span>
                          <span>{issue.author}</span>
                          <span>{issue.commentCount} comments</span>
                          <span>
                            updated{' '}
                            {new Date(issue.updatedAt).toLocaleDateString()}
                          </span>
                          {issue.labels.map((label) => (
                            <span
                              key={label}
                              className="rounded-full bg-slate-800 px-2 text-slate-300"
                            >
                              {label}
                            </span>
                          ))}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {issuesTruncated && (
                <p className="text-xs text-slate-500">
                  Showing only the most recently updated issues.
                </p>
              )}
            </>
          ) : (
            BUG_FIELDS.map((field) => {
              const props = {
                value: bug[field.key],
                maxLength: field.max,
                minLength: field.min || undefined,
                required: field.min > 0,
                className: INPUT_CLASS,
                onChange: (
                  event: React.ChangeEvent<
                    HTMLInputElement | HTMLTextAreaElement
                  >
                ) => setBug({ ...bug, [field.key]: event.target.value }),
              }

              return (
                <label key={field.key} className="block text-sm text-slate-300">
                  {field.label}
                  {field.rows === 1 ? (
                    <input {...props} />
                  ) : (
                    <textarea {...props} rows={field.rows} />
                  )}
                </label>
              )
            })
          )}

          <button
            type="submit"
            disabled={loading || (mode === 'github_issue' && selected === null)}
            className={BUTTON_CLASS}
          >
            <Search size={16} />

            {loading ? 'Investigating...' : 'Investigate'}
          </button>
        </form>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center">
          <Bug size={30} className="mx-auto mb-4 text-indigo-400" />

          <p className="font-semibold text-white">
            Investigating...
          </p>

          <p className="mt-2 text-sm text-slate-400">
            Searching indexed code and generating the report. A local
            model on CPU can take several minutes.
          </p>
        </div>
      )}

      {result && !loading && (
        <>
          {!result.retrieval.keywordMatch && (
            <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-300">
              No indexed code matched this report, so treat the analysis
              below as a guess.
            </p>
          )}

          {result.issue && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">
                    GitHub Issue #{result.issue.number}
                  </p>

                  <h3 className="mt-2 text-lg font-semibold text-white">
                    {result.issue.title}
                  </h3>
                </div>

                <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs text-emerald-400">
                  {result.issue.state}
                </span>
              </div>

              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                {result.issue.body || 'No issue description provided.'}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {result.issue.labels.map((label) => (
                  <span
                    key={label}
                    className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300"
                  >
                    {label}
                  </span>
                ))}
              </div>

              <a
                href={result.issue.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-block text-sm text-indigo-400 hover:text-indigo-300"
              >
                Open issue on GitHub ↗
              </a>
            </div>
          )}

          <div className="rounded-2xl border border-indigo-500/20 bg-slate-900/50 p-6">
            <div className="mb-5 flex items-center gap-2 border-b border-slate-800 pb-4">
              <Sparkles size={19} className="text-indigo-400" />

              <h3 className="font-semibold text-white">
                Investigation Report: {result.title}
              </h3>
            </div>

            <div className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-300">
              {result.investigation}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
            <h3 className="font-semibold text-white">
              Investigation statistics
            </h3>

            <div className="mt-4 grid grid-cols-3 gap-3">
              {[
                {
                  label: 'Chunks scanned',
                  value: result.retrieval.chunksScanned,
                },
                {
                  label: 'Chunks used',
                  value: result.retrieval.chunksUsed,
                },
                {
                  label: 'Comments',
                  value: result.retrieval.commentsRetrieved,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl bg-slate-950 p-3"
                >
                  <p className="text-2xl font-bold text-white">
                    {item.value}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    {item.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
            <h3 className="font-semibold text-white">
              Relevant code retrieved
            </h3>

            <div className="mt-4 space-y-3">
              {result.sources.map((source, index) => (
                <div
                  key={`${source.path}-${source.startLine}-${index}`}
                  className="flex items-start gap-3 rounded-xl bg-slate-950 p-4"
                >
                  <FileCode2
                    size={18}
                    className="mt-1 shrink-0 text-indigo-400"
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
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
