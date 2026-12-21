import { useEffect, useRef, useState } from 'react'

import { api, errorMessage } from '../../lib/api'
import type { Patch } from './PatchReview'

interface Entry {
  command: string
  output: string
  exitCode?: number
  cwd?: string
}

const EXAMPLES = ['ls', 'npm test', 'node server.js & sleep 1; wget -qO- http://localhost:3000/']

export default function TerminalPanel({ base, patches }: { base: string; patches: Patch[] }) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [command, setCommand] = useState('')
  const [taskId, setTaskId] = useState('')
  const [running, setRunning] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const changes = patches.filter(
    (patch) => patch.files.length > 0 && !['CANCELLED', 'COMPLETED'].includes(patch.status)
  )

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [entries, running])

  async function run() {
    const text = command.trim()
    if (!text || running) return

    setRunning(true)
    setCommand('')

    try {
      const { data } = await api.post<{ data: Omit<Entry, 'command'> }>(`${base}/terminal`, {
        command: text,
        taskId: taskId || undefined,
      })
      setEntries((current) => [...current, { command: text, ...data.data }])
    } catch (error) {
      setEntries((current) => [
        ...current,
        { command: text, output: errorMessage(error, 'The command could not run.') },
      ])
    } finally {
      setRunning(false)
    }
  }

  return (
    <section aria-label="Terminal" className="flex h-72 shrink-0 flex-col border-t border-slate-800 bg-slate-950 font-mono text-xs">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-1.5">
        <span className="font-semibold text-slate-300">Terminal</span>
        <label className="flex items-center gap-1.5 text-slate-500">
          on
          <select
            value={taskId}
            onChange={(event) => setTaskId(event.target.value)}
            className="max-w-64 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-300"
          >
            <option value="">current code on GitHub</option>
            {changes.map((patch) => (
              <option key={patch.id} value={patch.id}>
                with change: {patch.title}
              </option>
            ))}
          </select>
        </label>
        <div className="ml-auto flex gap-1.5">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setCommand(example)}
              className="rounded border border-slate-800 px-1.5 py-0.5 text-slate-400 hover:border-slate-600"
            >
              {example.startsWith('node') ? 'start and call server' : example}
            </button>
          ))}
        </div>
      </div>

      <div role="log" className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        <p className="text-slate-600">
          Runs in a throwaway Docker container with no internet. Nothing is saved, and your files and
          GitHub are not changed.
        </p>
        {entries.map((entry, index) => (
          <div key={index} className="mt-2">
            <p className="text-indigo-300">
              {entry.cwd ?? ''} $ {entry.command}
            </p>
            <pre className="whitespace-pre-wrap break-all text-slate-300">{entry.output}</pre>
            {entry.exitCode !== undefined && (
              <p className={entry.exitCode === 0 ? 'text-emerald-400' : 'text-red-400'}>
                exit code {entry.exitCode}
              </p>
            )}
          </div>
        ))}
        {running && <p className="mt-2 animate-pulse text-slate-500">Running…</p>}
        <div ref={end} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          void run()
        }}
        className="flex items-center gap-2 border-t border-slate-800 px-3 py-1.5"
      >
        <span className="text-slate-500">$</span>
        <input
          value={command}
          onChange={(event) => setCommand(event.target.value)}
          aria-label="Command"
          placeholder="npm test"
          maxLength={1000}
          className="flex-1 bg-transparent text-white outline-none placeholder:text-slate-600"
        />
      </form>
    </section>
  )
}
