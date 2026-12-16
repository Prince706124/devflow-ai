
import {
  Navigate,
  NavLink,
  Route,
  Routes,
} from 'react-router'

import { Github } from 'lucide-brands'

import {
  Activity,
  ArrowUpRight,
  Bell,
  Bot,
  Clock3,
  FolderGit2,
  GitPullRequest,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
} from 'lucide-react'

// Navigation item styling
const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
    isActive
      ? 'bg-indigo-500/15 text-indigo-300'
      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
  }`

// Sidebar
function Sidebar() {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-950 p-4 max-md:w-16 max-md:px-2">

      <div className="mb-10 flex items-center gap-3 px-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500">
          <Sparkles size={21} className="text-white" />
        </div>

        <div className="max-md:hidden">
          <h1 className="text-base font-bold text-white">
            DevFlow AI
          </h1>
          <p className="text-xs text-slate-500">
            Developer workspace
          </p>
        </div>
      </div>

      <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-600 max-md:hidden">
        Workspace
      </p>

      <nav className="space-y-2">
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

      <div className="mt-auto rounded-xl border border-slate-800 bg-slate-900 p-3 max-md:hidden">
        <div className="mb-2 flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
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
  return (
    <header className="flex h-16 items-center justify-between border-b border-slate-800 px-7 max-md:px-4">

      <div className="flex items-center gap-2 text-sm text-slate-400">
        <TerminalSquare size={17} />
        <span>My Workspace</span>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative hidden sm:block">
          <Search
            size={16}
            className="absolute left-3 top-2.5 text-slate-500"
          />

          <input
            placeholder="Search workspace..."
            className="w-64 rounded-lg border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-indigo-500"
          />
        </div>

        <button
          type="button"
          aria-label="Notifications"
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
        >
          <Bell size={19} />
        </button>

        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500 text-sm font-semibold text-white">
          P
        </div>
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
  icon: typeof Github
  title: string
  value: string
  description: string
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
      <div className="mb-5 flex items-center justify-between">
        <p className="text-sm text-slate-400">{title}</p>
        <Icon size={19} className="text-indigo-400" />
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
    <div className="space-y-7">

      <div>
        <p className="mb-2 text-sm text-indigo-400">
          Developer workspace
        </p>

        <h2 className="text-3xl font-bold tracking-tight text-white">
          Welcome to DevFlow AI
        </h2>

        <p className="mt-2 text-sm text-slate-400">
          Your AI-powered GitHub development assistant.
        </p>
      </div>

      {/* Getting started section */}
      <section className="relative overflow-hidden rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 p-7">

        <div className="relative z-10 max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-400/20 bg-indigo-400/10 px-3 py-1 text-xs text-indigo-300">
            <Sparkles size={14} />
            Autonomous developer agent
          </div>

          <h3 className="text-2xl font-bold text-white">
            Build better software with AI.
          </h3>

          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">
            Connect your GitHub repository, let DevFlow understand
            your codebase, investigate issues, and help you develop
            reliable solutions.
          </p>

          <NavLink
            to="/repositories"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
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

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="font-semibold text-white">
              Recent activity
            </h3>

            <Clock3 size={18} className="text-slate-500" />
          </div>

          <div className="flex min-h-40 flex-col items-center justify-center text-center">
            <Activity size={30} className="mb-3 text-slate-600" />

            <p className="text-sm text-slate-300">
              No activity yet
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Your agent activities will appear here.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="mb-5 font-semibold text-white">
            Development workflow
          </h3>

          <div className="space-y-5">
            {[
              'Connect your GitHub repository',
              'Understand your codebase',
              'Investigate GitHub issues',
              'Generate and test code fixes',
              'Review and create pull requests',
            ].map((item, index) => (
              <div key={item} className="flex items-center gap-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs text-indigo-300">
                  {index + 1}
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
  return (
    <div>
      <h2 className="text-2xl font-bold text-white">Repositories</h2>

      <p className="mt-2 text-sm text-slate-400">
        Manage the GitHub repositories connected to DevFlow AI.
      </p>

      <div className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-10 text-center">
        <Github size={38} className="mx-auto mb-4 text-slate-500" />

        <h3 className="font-semibold text-white">
          No repositories connected
        </h3>

        <p className="mt-2 text-sm text-slate-500">
          GitHub App integration will be implemented in a later phase.
        </p>
      </div>
    </div>
  )
}

// Agent tasks page
function Tasks() {
  return (
    <div>
      <h2 className="text-2xl font-bold text-white">Agent Tasks</h2>

      <p className="mt-2 text-sm text-slate-400">
        Monitor issue investigations and autonomous development tasks.
      </p>

      <div className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-10 text-center">
        <Bot size={38} className="mx-auto mb-4 text-slate-500" />

        <h3 className="font-semibold text-white">
          No agent tasks yet
        </h3>

        <p className="mt-2 text-sm text-slate-500">
          Your agent execution history will appear here.
        </p>
      </div>
    </div>
  )
}

// Settings page
function SettingsPage() {
  return (
    <div>
      <h2 className="text-2xl font-bold text-white">Settings</h2>

      <p className="mt-2 text-sm text-slate-400">
        Configure your DevFlow AI workspace.
      </p>

      <div className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h3 className="font-semibold text-white">Integrations</h3>
        <p className="mt-2 text-sm text-slate-500">
          GitHub and AI provider configuration will be added in upcoming phases.
        </p>
      </div>
    </div>
  )
}

// Root application
function App() {
  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-200">

      <Sidebar />

      <div className="min-w-0 flex-1">
        <Topbar />

        <main className="mx-auto max-w-7xl p-7 max-md:p-4">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/repositories" element={<Repositories />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </main>
      </div>

    </div>
  )
}

export default App

