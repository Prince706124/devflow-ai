
import {
  Navigate,
  NavLink,
  Route,
  Routes,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router'
import { useEffect, useState } from 'react'
import { api } from './lib/api'

import Login from './pages/Login'
import ProtectedRoute from './components/ProtectedRoute'
import { useAuth } from './features/auth/AuthContext'
import RepositoryExplorer from './features/repositories/RepositoryExplorer'
import RepositoryDependencyGraph from './features/repositories/RepositoryDependencyGraph'
import RepositoryAssistant from './features/repositories/RepositoryAssistant'
import IssueInvestigator from './features/repositories/IssueInvestigator'


import { Github } from 'lucide-brands'


import {
  Activity,
  ArrowUpRight,
  Bell,
  Bot,
  Check,
  Clock3,
  FolderGit2,
  GitBranch,
  GitPullRequest,
  LayoutDashboard,
  LogOut,
  LockKeyhole,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Globe2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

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

// Navigation item styling
const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all max-md:justify-center ${
    isActive
      ? 'border border-indigo-400/10 bg-indigo-500/15 text-indigo-300 shadow-[inset_3px_0_0_rgba(129,140,248,0.9)]'
      : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-white'
  }`

// Sidebar
function Sidebar() {
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-800/80 bg-[#0a0f1d] px-3 py-5 max-md:w-16 max-md:px-2">
      <NavLink to="/dashboard" className="mb-8 flex items-center gap-3 px-2 max-md:justify-center">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500 shadow-[0_8px_30px_rgba(99,102,241,0.25)]">
          <Sparkles size={21} className="text-white" />
        </div>

        <div className="max-md:hidden">
          <h1 className="text-[15px] font-bold tracking-tight text-white">
            DevFlow AI
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Developer workspace
          </p>
        </div>
      </NavLink>

      <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600 max-md:hidden">
        Workspace
      </p>

      <nav className="space-y-1">
        <NavLink to="/dashboard" className={navClass}>
          <LayoutDashboard size={18} />
          <span className="max-md:hidden">Dashboard</span>
        </NavLink>

        <NavLink to="/repositories" className={navClass}>
          <FolderGit2 size={18} />
          <span className="max-md:hidden">Repositories</span>
        </NavLink>

        <NavLink to="/tasks" className={navClass}>
          <Bot size={18} />
          <span className="max-md:hidden">Agent Tasks</span>
        </NavLink>

        <NavLink to="/settings" className={navClass}>
          <Settings size={18} />
          <span className="max-md:hidden">Settings</span>
        </NavLink>
      </nav>

      <div className="mt-auto rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 max-md:hidden">
        <div className="mb-2 flex items-center gap-2">
          <span className="relative h-2 w-2 rounded-full bg-emerald-400">
            <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-40" />
          </span>
          <span className="text-xs font-medium text-emerald-400">
            System ready
          </span>
        </div>

        <p className="text-xs leading-relaxed text-slate-500">
          Your development workspace is ready to be configured.
        </p>
      </div>
    </aside>
  )
}

// Top navigation
function Topbar() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const currentPage =
    location.pathname === '/repositories'
      ? 'Repositories'
      : location.pathname === '/tasks'
        ? 'Agent Tasks'
        : location.pathname === '/settings'
          ? 'Settings'
          : 'Dashboard'

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-800/80 bg-[#0b1020]/90 px-7 backdrop-blur-xl max-md:px-4">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/70 text-slate-500">
          <TerminalSquare size={16} />
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">
            Workspace
          </p>
          <p className="text-sm font-medium text-slate-200">{currentPage}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative hidden sm:block">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-2.5 text-slate-500"
          />

          <input
            placeholder="Search workspace..."
            className="w-56 rounded-lg border border-slate-800 bg-slate-900/60 py-2 pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/10"
          />
        </div>

        <button
          type="button"
          aria-label="Notifications"
          className="relative rounded-lg p-2.5 text-slate-400 transition hover:bg-slate-800/70 hover:text-white"
        >
          <Bell size={19} />
          <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-indigo-400 ring-2 ring-[#0b1020]" />
        </button>

        <div
          title={user?.githubLogin}
          className="ml-1 flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-slate-700 bg-indigo-500 text-sm font-semibold text-white"
        >
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.githubLogin}
              className="h-full w-full object-cover"
            />
          ) : (
            user?.githubLogin?.charAt(0).toUpperCase() ?? 'U'
          )}
        </div>

        <button
          type="button"
          aria-label="Sign out"
          title="Sign out"
          onClick={async () => {
            try {
              await logout()
              window.location.assign('/login')
            } catch (error) {
              console.error('Logout failed:', error)
            }
          }}
          className="ml-1 rounded-lg p-2.5 text-slate-500 transition hover:bg-slate-800/70 hover:text-slate-200"
        >
          <LogOut size={17} />
        </button>
      </div>
    </header>
  )
}

// Dashboard statistics card
function StatCard({
  icon: Icon,
  title,
  value,
  description,
}: {
  icon: LucideIcon
  title: string
  value: string
  description: string
}) {
  return (
    <div className="group rounded-xl border border-slate-800/80 bg-slate-900/55 p-5 transition hover:-translate-y-0.5 hover:border-slate-700 hover:bg-slate-900/80">
      <div className="mb-5 flex items-center justify-between">
        <p className="text-sm text-slate-400">{title}</p>
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-400/10 bg-indigo-500/10">
          <Icon size={18} className="text-indigo-400" />
        </div>
      </div>

      <h3 className="text-3xl font-bold text-white">{value}</h3>

      <p className="mt-2 text-xs text-slate-500">
        {description}
      </p>
    </div>
  )
}

// Dashboard page
function Dashboard() {
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 max-sm:block">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">
            Developer workspace
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-white max-sm:text-2xl">
            Welcome to DevFlow AI
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            Your AI-powered GitHub development assistant.
          </p>
        </div>
        <NavLink
          to="/tasks"
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-indigo-500/50 hover:text-white max-sm:w-full max-sm:justify-center"
        >
          <Plus size={16} />
          New agent task
        </NavLink>
      </div>

      {/* Getting started section */}
      <section className="relative overflow-hidden rounded-2xl border border-indigo-400/15 bg-[radial-gradient(circle_at_85%_20%,rgba(99,102,241,0.16),transparent_28%),linear-gradient(135deg,rgba(49,46,129,0.28),rgba(15,23,42,0.88)_58%,rgba(2,6,23,0.9))] p-7 max-sm:p-5">
        <div className="absolute inset-0 opacity-[0.07]" style={{
          backgroundImage: 'linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
          maskImage: 'linear-gradient(to left, black, transparent 75%)',
        }} />

        <div className="relative z-10 max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-400/20 bg-indigo-400/10 px-3 py-1 text-xs font-medium text-indigo-300">
            <Sparkles size={14} />
            Autonomous developer agent
          </div>

          <h3 className="text-2xl font-bold tracking-tight text-white">
            Build better software with AI.
          </h3>

          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">
            Connect your GitHub repository, let DevFlow understand
            your codebase, investigate issues, and help you develop
            reliable solutions.
          </p>

          <NavLink
            to="/repositories"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_30px_rgba(99,102,241,0.22)] transition hover:-translate-y-0.5 hover:bg-indigo-400"
          >
            <Plus size={17} />
            Explore repositories
            <ArrowUpRight size={16} />
          </NavLink>
        </div>

        <Bot
          size={170}
          className="absolute -bottom-8 -right-5 text-indigo-400/10"
        />
      </section>

      {/* Statistics */}
      <section>
        <h3 className="mb-4 text-sm font-semibold text-white">
          Workspace overview
        </h3>

        <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
          <StatCard
            icon={Github}
            title="Repositories"
            value="0"
            description="Connected repositories"
          />

          <StatCard
            icon={Activity}
            title="Agent tasks"
            value="0"
            description="Tasks executed"
          />

          <StatCard
            icon={GitPullRequest}
            title="Pull requests"
            value="0"
            description="Created through DevFlow"
          />

          <StatCard
            icon={ShieldCheck}
            title="Test executions"
            value="0"
            description="Automated test runs"
          />
        </div>
      </section>

      {/* Activity and workflow */}
      <section className="grid grid-cols-2 gap-5 max-lg:grid-cols-1">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/55 p-5">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="font-semibold text-white">
              Recent activity
            </h3>

            <Clock3 size={18} className="text-slate-500" />
          </div>

          <div className="flex min-h-44 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-slate-800 bg-slate-950/60">
              <Activity size={21} className="text-slate-600" />
            </div>

            <p className="text-sm text-slate-300">
              No activity yet
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Your agent activities will appear here.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-900/55 p-5">
          <h3 className="mb-5 font-semibold text-white">
            Development workflow
          </h3>

          <div className="space-y-1">
            {[
              'Connect your GitHub repository',
              'Understand your codebase',
              'Investigate GitHub issues',
              'Generate and test code fixes',
              'Review and create pull requests',
            ].map((item, index) => (
              <div key={item} className="group flex items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-slate-800/40">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800/80 text-xs font-semibold text-indigo-300 group-hover:border-indigo-500/30 group-hover:bg-indigo-500/10">
                  {index === 0 ? <Check size={13} /> : index + 1}
                </div>

                <p className="text-sm text-slate-400">
                  {item}
                </p>
              </div>
            ))}
          </div>
        </div>

      </section>
    </div>
  )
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
  <div>
    {/* Page heading */}
    <div className="mb-6 flex items-center justify-between">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">
          Integrations
        </p>

        <h2 className="text-2xl font-bold text-white">
          Repositories
        </h2>

        <p className="mt-2 text-sm text-slate-400">
          Manage the GitHub repositories connected to DevFlow AI.
        </p>
      </div>

      {/* Always keep Connect Repository available */}
      <button
        onClick={() => {
          window.location.assign(
            `${import.meta.env.VITE_API_URL}/github/install`
          )
        }}
        className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
      >
        <Plus size={16} />
        Connect Repository
      </button>
    </div>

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
                onClick={() => navigate(`/repositories/${repo.id}`)}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-950/40 transition hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
              >
                Explore
                <ArrowUpRight size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
)
}

// Agent tasks page
function Tasks() {
  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">
            Automation
          </p>
          <h2 className="text-2xl font-bold text-white">Agent Tasks</h2>
          <p className="mt-2 text-sm text-slate-400">
            Monitor issue investigations and autonomous development tasks.
          </p>
        </div>
        <button
          type="button"
          disabled
          className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3.5 py-2 text-sm font-semibold text-slate-400"
        >
          <Plus size={16} />
          New task
        </button>
      </div>

      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/45 px-6 py-16 text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700 bg-slate-950/60">
          <Bot size={26} className="text-slate-400" />
        </div>
        <h3 className="font-semibold text-white">No agent tasks yet</h3>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
          Create a task after connecting a repository. Your investigations and pull requests will appear here.
        </p>
      </div>
    </div>
  )
}

// Settings page
function SettingsPage() {
  return (
    <div>
      <div className="mb-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">
          Workspace
        </p>
        <h2 className="text-2xl font-bold text-white">Settings</h2>
        <p className="mt-2 text-sm text-slate-400">
          Configure your DevFlow AI workspace.
        </p>
      </div>

      <div className="space-y-4">
        <section className="rounded-xl border border-slate-800/80 bg-slate-900/55 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <Github size={18} className="text-slate-400" />
                <h3 className="font-semibold text-white">GitHub</h3>
              </div>
              <p className="text-sm text-slate-500">
                Repository access and pull request automation.
              </p>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-400">
              Not connected
            </span>
          </div>
        </section>

        <section className="rounded-xl border border-slate-800/80 bg-slate-900/55 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <Sparkles size={18} className="text-slate-400" />
                <h3 className="font-semibold text-white">AI provider</h3>
              </div>
              <p className="text-sm text-slate-500">
                Configure the model used for investigations and code changes.
              </p>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-400">
              Not configured
            </span>
          </div>
        </section>
      </div>
    </div>
  )
}

// Root application
function AppLayout() {
  return (
    <div className="flex min-h-screen bg-[#080d1a] text-slate-200">

      <Sidebar />

      <div className="min-w-0 flex-1 bg-[radial-gradient(circle_at_top_right,rgba(99,102,241,0.04),transparent_28%)]">
        <Topbar />

        <main className="mx-auto max-w-7xl p-7 max-md:p-4">
          <Outlet />
        </main>
      </div>

    </div>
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

          <Route
            index
            element={<Navigate to="/dashboard" replace />}
          />

          <Route
            path="/dashboard"
            element={<Dashboard />}
          />

          <Route
            path="/repositories"
            element={<Repositories />}
          />

           <Route
      path="repositories/:repositoryId"
      element={<RepositoryExplorer />}
    />

    <Route
  path="repositories/:repositoryId/dependencies"
  element={<RepositoryDependencyGraph />}
/>

          <Route
            path="/tasks"
            element={<Tasks />}
          />

          <Route
            path="/settings"
            element={<SettingsPage />}
          />

          <Route
            path="*"
            element={<Navigate to="/dashboard" replace />}
          />

          <Route
  path="repositories/:repositoryId/assistant"
  element={<RepositoryAssistant />}
/>

<Route
  path="repositories/:repositoryId/issues/investigate"
  element={<IssueInvestigator />}
/>

        </Route>
      </Route>

    </Routes>
  )
}


export default App

