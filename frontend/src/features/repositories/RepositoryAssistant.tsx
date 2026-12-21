import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { ArrowUp, CircleDot, FileCode2, Sparkles, Square, SquareTerminal, Trash2 } from 'lucide-react'
import Markdown from 'react-markdown'
import axios from 'axios'

import { api, errorMessage } from '../../lib/api'
import { PageHeader } from '../../components/AppLayout'
import PatchCard, { type Patch, type PatchAction } from './PatchReview'
import TerminalPanel from './TerminalPanel'
import { detectIntent, isFollowUp, toProblem, type Intent } from './intent'

interface Source {
  path: string
  startLine: number
  endLine: number
}

interface Message {
  role: 'user' | 'assistant'
  text: string
  sources?: Source[]
  taskId?: string
  // Set on analyses, so the change can be requested with one click.
  canEdit?: boolean
  error?: boolean
}

interface Problem {
  input: ReturnType<typeof toProblem>
  analysis: string
}

interface Issue {
  number: number
  title: string
  state: string
}

type Mode = 'auto' | Intent

const MODES: [Mode, string][] = [
  ['auto', 'Auto'],
  ['ask', 'Ask'],
  ['investigate', 'Analyze'],
  ['edit', 'Edit'],
]

const SUGGESTIONS = [
  'How is this project structured?',
  'The server logs the wrong port on startup',
  'Add input validation to the API routes',
]

const WORKING: Record<Intent, string> = {
  ask: 'Reading the code',
  investigate: 'Analyzing the problem',
  edit: 'Writing the changes',
}

// The conversation survives moving between pages, until the tab closes.
function useSaved<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    const saved = sessionStorage.getItem(key)
    return saved ? (JSON.parse(saved) as T) : initial
  })

  useEffect(() => sessionStorage.setItem(key, JSON.stringify(value)), [key, value])

  return [value, setValue] as const
}

function Elapsed() {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => clearInterval(timer)
  }, [])

  return <span className="tabular-nums">{seconds}s</span>
}

export default function RepositoryAssistant() {
  const { repositoryId } = useParams()
  // A different repository starts with its own conversation.
  return <Chat key={repositoryId} repositoryId={repositoryId!} />
}

function Chat({ repositoryId }: { repositoryId: string }) {
  const base = `/analysis/repositories/${repositoryId}`

  const [messages, setMessages] = useSaved<Message[]>(`chat:${repositoryId}`, [])
  const [problem, setProblem] = useSaved<Problem | null>(`problem:${repositoryId}`, null)
  const [patches, setPatches] = useState<Patch[]>([])
  const [draft, setDraft] = useState('')
  const [mode, setMode] = useState<Mode>('auto')
  const [working, setWorking] = useState<Intent | null>(null)
  const [deciding, setDeciding] = useState(false)
  const [showTerminal, setShowTerminal] = useState(false)
  const [issues, setIssues] = useState<Issue[] | null>(null)
  const [showIssues, setShowIssues] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)

  const loadPatches = useCallback(
    async () => setPatches((await api.get<{ data: Patch[] }>(`${base}/patches`)).data.data),
    [base]
  )

  useEffect(() => {
    loadPatches().catch((error) => setNotice(errorMessage(error, 'Unable to load earlier changes.')))
  }, [loadPatches])

  // The agent and test runs work in the background, so poll while one is active.
  const testing = patches.some((patch) => ['TESTING', 'PLANNING'].includes(patch.status))

  useEffect(() => {
    if (!testing) return

    const timer = setInterval(() => loadPatches().catch(() => {}), 4000)
    return () => clearInterval(timer)
  }, [testing, loadPatches])

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, working])

  const reply = (message: Omit<Message, 'role'>) =>
    setMessages((current) => [...current, { role: 'assistant', ...message }])

  async function send(text: string, intent: Intent) {
    if (working || text.trim().length < 3) return

    setMessages((current) => [...current, { role: 'user', text: text.trim() }])
    setDraft('')
    setShowIssues(false)
    setWorking(intent)
    const controller = new AbortController()
    request.current = controller
    const options = { signal: controller.signal }

    try {
      if (intent === 'ask') {
        const { data } = await api.post<{ data: { answer: string; sources: Source[] } }>(
          `${base}/ask`,
          { question: text.trim().slice(0, 2000) },
          options
        )
        reply({ text: data.data.answer, sources: data.data.sources })
      } else if (intent === 'investigate') {
        const input = toProblem(text)
        const { data } = await api.post<{ data: { investigation: string; sources: Source[] } }>(
          `${base}/investigate`,
          input,
          options
        )
        setProblem({ input, analysis: data.data.investigation })
        reply({ text: data.data.investigation, sources: data.data.sources, canEdit: true })
      } else {
        const followUp = problem && isFollowUp(text)
        const { data } = await api.post<{ data: { taskId: string } }>(
          `${base}/patches`,
          followUp
            ? { ...problem, feedback: text.slice(0, 1000) }
            : { input: toProblem(text) },
          options
        )
        await loadPatches()
        reply({ text: '', taskId: data.data.taskId })
      }
    } catch (error) {
      reply(
        axios.isCancel(error)
          ? { text: 'Stopped waiting. The model may still finish in the background.' }
          : { text: errorMessage(error, 'The request failed. Is the backend running?'), error: true }
      )
    } finally {
      setWorking(null)
    }
  }

  async function handlePatchAction(id: string, action: PatchAction) {
    try {
      setDeciding(true)
      setNotice(null)

      if (action === 'approve' || action === 'reject') {
        await api.post(`/analysis/patches/${id}/decision`, { decision: action })
      } else {
        await api.post(`/analysis/patches/${id}/${action}`)
      }
    } catch (error) {
      setNotice(errorMessage(error, 'That action failed.'))
    } finally {
      await loadPatches().catch(() => {})
      setDeciding(false)
    }
  }

  async function toggleIssues() {
    setShowIssues((shown) => !shown)

    if (!issues) {
      try {
        const { data } = await api.get<{ data: { issues: Issue[] } }>(`${base}/issues`)
        setIssues(data.data.issues)
      } catch (error) {
        setNotice(errorMessage(error, 'Unable to load GitHub issues.'))
        setShowIssues(false)
      }
    }
  }

  const submit = () => send(draft, mode === 'auto' ? detectIntent(draft) : mode)
  const earlier = patches.filter((patch) => !messages.some((message) => message.taskId === patch.id))

  return (
    <>
      <PageHeader title="Assistant" subtitle="Ask, analyze or change this repository">
        <button
          type="button"
          onClick={() => setShowTerminal((shown) => !shown)}
          aria-expanded={showTerminal}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <SquareTerminal size={13} />
          Terminal
        </button>
        <button
          type="button"
          disabled={messages.length === 0 || working !== null}
          onClick={() => {
            setMessages([])
            setProblem(null)
          }}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40"
        >
          <Trash2 size={13} />
          New chat
        </button>
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-5 px-5 py-6">
        {earlier.length > 0 && (
          <details className="rounded-lg border border-slate-800 px-4 py-2">
            <summary className="cursor-pointer text-sm text-slate-400">
              Earlier changes ({earlier.length})
            </summary>
            <div className="mt-3 space-y-3 pb-2">
              {earlier.map((patch) => (
                <PatchCard key={patch.id} patch={patch} busy={deciding} onAction={handlePatchAction} />
              ))}
            </div>
          </details>
        )}

        {messages.length === 0 && (
          <div className="pt-10 text-center">
            <Sparkles size={28} className="mx-auto text-indigo-400" />
            <h2 className="mt-3 text-lg font-semibold text-white">What should we work on?</h2>
            <p className="mt-1 text-sm text-slate-400">
              Ask about the code, describe a problem, or tell me what to change.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setDraft(suggestion)}
                  className="rounded-md border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-600"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) => {
          if (message.role === 'user') {
            return (
              <div key={index} className="flex justify-end">
                <p className="max-w-[80%] whitespace-pre-wrap break-words rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm text-white">
                  {message.text}
                </p>
              </div>
            )
          }

          const patch = patches.find((item) => item.id === message.taskId)

          return (
            <div key={index} className="flex gap-3">
              <Sparkles size={16} className="mt-1 shrink-0 text-indigo-400" />
              <div className="min-w-0 flex-1 space-y-3">
                {message.taskId ? (
                  patch ? (
                    <PatchCard patch={patch} busy={deciding} onAction={handlePatchAction} />
                  ) : (
                    <p className="text-sm text-slate-500">This change is no longer in the recent list.</p>
                  )
                ) : message.error ? (
                  <p role="alert" className="text-sm text-red-400">
                    {message.text}
                  </p>
                ) : (
                  <div className="markdown text-sm leading-6 text-slate-300">
                    <Markdown>{message.text}</Markdown>
                  </div>
                )}

                {message.sources && message.sources.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {message.sources.map((source) => (
                      <span
                        key={`${source.path}:${source.startLine}`}
                        className="flex items-center gap-1.5 rounded border border-slate-800 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-400"
                      >
                        <FileCode2 size={11} />
                        {source.path}:{source.startLine}-{source.endLine}
                      </span>
                    ))}
                  </div>
                )}

                {message.canEdit && index === messages.length - 1 && (
                  <button
                    type="button"
                    disabled={working !== null}
                    onClick={() => send('Make the changes', 'edit')}
                    className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    Make the changes
                  </button>
                )}
              </div>
            </div>
          )
        })}

        {working && (
          <div role="status" className="flex items-center gap-3 text-sm text-slate-400">
            <Sparkles size={16} className="animate-pulse text-indigo-400" />
            {WORKING[working]}… <Elapsed />
            <span className="text-xs text-slate-600">this can take a little while</span>
          </div>
        )}
        <div ref={end} />
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl px-5 pb-4">

      {notice && (
        <p role="alert" className="pb-2 text-sm text-red-400">
          {notice}
        </p>
      )}

      {showIssues && (
        <ul className="mb-2 max-h-56 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900">
          {!issues ? (
            <li className="px-3 py-2 text-sm text-slate-400">Loading issues…</li>
          ) : issues.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-400">This repository has no GitHub issues.</li>
          ) : (
            issues.map((issue) => (
              <li key={issue.number}>
                <button
                  type="button"
                  disabled={working !== null}
                  onClick={() => send(`Investigate issue #${issue.number}: ${issue.title}`, 'investigate')}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-300 hover:bg-slate-800"
                >
                  <CircleDot size={14} className={issue.state === 'open' ? 'text-emerald-400' : 'text-slate-500'} />
                  <span className="truncate">
                    #{issue.number} {issue.title}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="rounded-lg border border-slate-700 bg-slate-900 focus-within:border-indigo-500"
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void submit()
            }
          }}
          aria-label="Message"
          placeholder="Describe a problem, ask a question, or say what to change…"
          rows={2}
          maxLength={13000}
          className="block w-full resize-none bg-transparent px-3.5 py-3 text-sm text-white outline-none placeholder:text-slate-500"
        />

        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          <div className="flex items-center gap-2">
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as Mode)}
              aria-label="Mode"
              className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-300"
            >
              {MODES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleIssues}
              aria-expanded={showIssues}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <CircleDot size={13} />
              GitHub issues
            </button>
          </div>

          {working ? (
            <button
              type="button"
              onClick={() => request.current?.abort()}
              aria-label="Stop"
              className="rounded-md bg-slate-700 p-1.5 text-white hover:bg-slate-600"
            >
              <Square size={15} />
            </button>
          ) : (
            <button
              type="submit"
              disabled={draft.trim().length < 3}
              aria-label="Send"
              className="rounded-md bg-indigo-600 p-1.5 text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              <ArrowUp size={15} />
            </button>
          )}
        </div>
      </form>
      </div>

      {/* Stays mounted so closing it keeps the history. */}
      <div hidden={!showTerminal}>
        <TerminalPanel base={base} patches={patches} />
      </div>
    </>
  )
}
