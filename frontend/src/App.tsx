import { Navigate, Route, Routes, useNavigate } from 'react-router'
import { useEffect, useState } from 'react'
import { api } from './lib/api'

import Login from './pages/Login'
import ProtectedRoute from './components/ProtectedRoute'
import AppLayout, { PageHeader } from './components/AppLayout'
import RepositoryExplorer from './features/repositories/RepositoryExplorer'
import RepositoryDependencyGraph from './features/repositories/RepositoryDependencyGraph'
import RepositoryAssistant from './features/repositories/RepositoryAssistant'

import { Github } from 'lucide-brands'
import {
  ArrowUpRight,
  FolderGit2,
  GitBranch,
  LockKeyhole,
  Plus,
  Globe2,
} from 'lucide-react'

interface Repository {
  id: string
  githubRepositoryId: string
  name: string
  fullName: string
  ownerLogin: string
  defaultBranch: string
  htmlUrl: string
  isPrivate: boolean
  createdAt: string
}

// Repositories page
function Repositories() {
  const navigate = useNavigate()
  const [repositories, setRepositories] = useState<Repository[]>([])
const [loading, setLoading] = useState(true)
const [error, setError] = useState<string | null>(null)

const fetchRepositories = async () => {
  try {
    setLoading(true)
    setError(null)

    const response = await api.get('/github/repositories')

    setRepositories(response.data.data)
  } catch (err) {
    console.error('Failed to fetch repositories:', err)
    setError('Unable to load repositories.')
  } finally {
    setLoading(false)
  }
}

useEffect(() => {
  fetchRepositories()
}, [])
  return (
    <>
      <PageHeader title="Repositories" subtitle="Connected through your GitHub App">
        <button
          onClick={() => window.location.assign(`${import.meta.env.VITE_API_URL}/github/install`)}
          className="flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600"
        >
          <Plus size={14} />
          Connect repository
        </button>
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-5xl">
    {/* Loading state */}
    {loading ? (
      <p className="py-10 text-center text-slate-400">
        Loading repositories...
      </p>
    ) : error ? (
      /* Error state */
      <div className="py-10 text-center">
        <p className="text-red-400">{error}</p>

        <button
          onClick={fetchRepositories}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white"
        >
          Retry
        </button>
      </div>
    ) : repositories.length === 0 ? (
      /* Empty state */
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/45 px-6 py-16 text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700 bg-slate-950/60">
          <Github size={26} className="text-slate-400" />
        </div>

        <h3 className="font-semibold text-white">
          No repositories connected
        </h3>

        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
          Connect a repository to give DevFlow context for issues,
          code changes, and pull requests.
        </p>
      </div>
    ) : (
      /* Repository cards */
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {repositories.map((repo) => (
          <div
            key={repo.id}
            className="group rounded-2xl border border-slate-800/80 bg-slate-900/45 p-5 transition duration-200 hover:-translate-y-0.5 hover:border-indigo-400/30 hover:bg-slate-900/75 hover:shadow-[0_16px_40px_rgba(2,6,23,0.28)]"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/70 text-indigo-300">
                <FolderGit2 size={19} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate font-semibold text-white">
                    {repo.name}
                  </h3>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    repo.isPrivate
                      ? 'border-amber-400/15 bg-amber-400/10 text-amber-300'
                      : 'border-emerald-400/15 bg-emerald-400/10 text-emerald-300'
                  }`}>
                    {repo.isPrivate ? <LockKeyhole size={11} /> : <Globe2 size={11} />}
                    {repo.isPrivate ? 'Private' : 'Public'}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm text-slate-500">
                  {repo.fullName}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2">
              <GitBranch size={14} className="shrink-0 text-slate-500" />
              <span className="text-xs text-slate-500">Default branch</span>
              <span className="ml-auto max-w-[55%] truncate rounded bg-slate-800/80 px-2 py-1 font-mono text-xs text-slate-300">
                {repo.defaultBranch}
              </span>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
              <a
                href={repo.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 transition hover:text-white"
              >
                View on GitHub
                <ArrowUpRight size={14} />
              </a>
              <button
                type="button"
                onClick={() => navigate(`/repositories/${repo.id}/assistant`)}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-950/40 transition hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
              >
                Open
                <ArrowUpRight size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
        </div>
      </div>
    </>
  )
}

function App() {
  return (
    <Routes>
      {/* Public route */}
      <Route path="/login" element={<Login />} />

      {/* Protected routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/repositories" element={<Repositories />} />
          <Route path="repositories/:repositoryId" element={<RepositoryExplorer />} />
          <Route
            path="repositories/:repositoryId/dependencies"
            element={<RepositoryDependencyGraph />}
          />
          <Route path="repositories/:repositoryId/assistant" element={<RepositoryAssistant />} />
          {/* "/" and old links such as /dashboard land on the repository list. */}
          <Route path="*" element={<Navigate to="/repositories" replace />} />
        </Route>
      </Route>
    </Routes>
  )
}

export default App
