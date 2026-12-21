export interface Patch {
  id: string
  title: string
  status: string
  createdAt: string
  explanation: string
  steps: { name: string; detail: string }[]
  metrics: { durationMs: number; attempts: number; modelCalls: number; inputTokens: number; outputTokens: number } | null
  files: { path: string; diff: string; reasons: string[] }[]
  test: { passed: boolean; command: string; log: string } | null
  pullRequest: { url: string; status: string } | null
}

export type PatchAction = 'approve' | 'reject' | 'test' | 'pull-request'

const STATUS_LABELS: Record<string, string> = {
  WAITING_FOR_APPROVAL: 'Needs review',
  APPROVED: 'Approved',
  CANCELLED: 'Rejected',
  TESTING: 'Running tests',
  PLANNING: 'Agent working',
  FAILED: 'No change made',
  IN_PROGRESS: 'Opening pull request',
  COMPLETED: 'Pull request created',
}

const BUTTON = 'rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-50'
const PRIMARY = `${BUTTON} bg-emerald-700 text-white hover:bg-emerald-600`
const SECONDARY = `${BUTTON} border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700`

function lineColor(line: string) {
  if (line.startsWith('+++') || line.startsWith('---')) return 'text-slate-500'
  if (line.startsWith('+')) return 'bg-emerald-500/10 text-emerald-300'
  if (line.startsWith('-')) return 'bg-red-500/10 text-red-300'
  if (line.startsWith('@@')) return 'text-indigo-400'
  return 'text-slate-400'
}

export default function PatchCard({
  patch,
  busy,
  onAction,
}: {
  patch: Patch
  busy: boolean
  onAction: (id: string, action: PatchAction) => void
}) {
  const button = (action: PatchAction, label: string, style: string) => (
    <button type="button" disabled={busy} onClick={() => onAction(patch.id, action)} className={style}>
      {label}
    </button>
  )

  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
        <p className="truncate text-sm font-medium text-white">
          {patch.files.length > 0
            ? `Proposed changes · ${patch.files.length} ${patch.files.length === 1 ? 'file' : 'files'}`
            : patch.title}
        </p>
        <span className="shrink-0 rounded-full border border-slate-700 px-2 py-0.5 text-xs text-slate-400">
          {STATUS_LABELS[patch.status] ?? patch.status}
        </span>
      </div>

      {patch.steps.length > 0 && (
        <details open={patch.status === 'PLANNING'} className="border-b border-slate-800 px-4 py-2 text-xs">
          <summary className="cursor-pointer text-slate-400">
            Agent steps ({patch.steps.length})
            {patch.metrics &&
              ` · ${Math.round(patch.metrics.durationMs / 1000)}s · ${patch.metrics.modelCalls} model calls · ${(
                (patch.metrics.inputTokens + patch.metrics.outputTokens) / 1000
              ).toFixed(1)}k tokens · ${patch.metrics.attempts} ${patch.metrics.attempts === 1 ? 'attempt' : 'attempts'}`}
          </summary>
          <ol className="mt-2 space-y-1 border-l border-slate-700 pl-3">
            {patch.steps.map((step, index) => (
              <li key={index} className="break-all text-slate-500">
                <span className="text-slate-300">{step.name}</span> · {step.detail}
              </li>
            ))}
          </ol>
        </details>
      )}

      {patch.status === 'PLANNING' && (
        <p role="status" className="animate-pulse px-4 py-3 text-sm text-slate-400">
          Working… you can leave this page.
        </p>
      )}

      {patch.explanation && (
        <p className="whitespace-pre-wrap px-4 py-3 text-sm text-slate-300">{patch.explanation}</p>
      )}

      {patch.files.map((file) => (
        <details key={file.path} open className="border-t border-slate-800">
          <summary className="cursor-pointer break-all px-4 py-2 font-mono text-xs text-slate-200">
            {file.path}
          </summary>
          <pre className="max-h-80 overflow-auto bg-slate-950 py-2 text-xs leading-5">
            {file.diff
              .split('\n')
              .filter((line) => !line.startsWith('==='))
              .map((line, index) => (
                <div key={index} className={`min-w-fit px-4 ${lineColor(line)}`}>
                  {line || ' '}
                </div>
              ))}
          </pre>
        </details>
      ))}

      {patch.test && patch.status !== 'TESTING' && (
        <details open={!patch.test.passed} className="border-t border-slate-800">
          <summary
            className={`cursor-pointer px-4 py-2 text-xs font-medium ${
              patch.test.passed ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            Tests {patch.test.passed ? 'passed' : 'failed'} — {patch.test.command}
          </summary>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap bg-slate-950 px-4 py-2 text-xs text-slate-400">
            {patch.test.log}
          </pre>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 px-4 py-3">
        {patch.status === 'WAITING_FOR_APPROVAL' && (
          <>
            {button('approve', 'Accept', PRIMARY)}
            {button('reject', 'Discard', SECONDARY)}
          </>
        )}

        {patch.status === 'APPROVED' && (
          <>
            {button('test', patch.test ? 'Run tests again' : 'Run tests', patch.test?.passed ? SECONDARY : PRIMARY)}
            {patch.test?.passed && button('pull-request', 'Create pull request', PRIMARY)}
          </>
        )}

        {patch.status === 'TESTING' && (
          <span role="status" className="text-xs text-slate-400">
            Running tests in a Docker sandbox…
          </span>
        )}

        {patch.pullRequest ? (
          <a href={patch.pullRequest.url} target="_blank" rel="noreferrer" className="text-xs text-indigo-400 hover:underline">
            View pull request ({patch.pullRequest.status.toLowerCase()}) ↗
          </a>
        ) : (
          <span className="ml-auto text-xs text-slate-500">Nothing is changed on GitHub yet</span>
        )}
      </div>
    </div>
  )
}
