import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useMatch } from 'react-router'
import { BookMarked, FileCode2, LogOut, MessageSquare, Network, Sparkles } from 'lucide-react'

import { api } from '../lib/api'
import { useAuth } from '../features/auth/AuthContext'

interface RepositoryLink {
  id: string
  name: string
}

const VIEWS = [
  { path: '/assistant', label: 'Assistant', icon: MessageSquare },
  { path: '', label: 'Files', icon: FileCode2 },
  { path: '/dependencies', label: 'Dependencies', icon: Network },
]

const itemClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] max-md:justify-center ${
    isActive ? 'bg-slate-800 font-medium text-white' : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
  }`

// The title bar every screen uses.
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children?: ReactNode
}) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-800 px-5">
      <div className="flex min-w-0 items-baseline gap-2.5">
        <h1 className="truncate text-sm font-semibold text-white">{title}</h1>
        {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </header>
  )
}

function Sidebar() {
  const { user, logout } = useAuth()
  const activeId = useMatch('/repositories/:repositoryId/*')?.params.repositoryId
  const [repositories, setRepositories] = useState<RepositoryLink[]>([])

  useEffect(() => {
    // The repository page reports loading errors; the sidebar just stays empty.
    api
      .get<{ data: RepositoryLink[] }>('/github/repositories')
      .then((response) => setRepositories(response.data.data))
      .catch(() => {})
  }, [])

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-800 bg-slate-900 max-md:w-14">
      <Link
        to="/repositories"
        className="flex h-12 items-center gap-2.5 border-b border-slate-800 px-4 text-sm font-semibold text-white"
      >
        <Sparkles size={18} className="shrink-0 text-indigo-400" />
        <span className="max-md:hidden">DevFlow AI</span>
      </Link>

      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
        <NavLink to="/repositories" end className={itemClass}>
          <BookMarked size={15} className="shrink-0" />
          <span className="max-md:hidden">All repositories</span>
        </NavLink>

        {repositories.length > 0 && (
          <p className="px-2.5 pb-1 pt-4 text-xs font-medium text-slate-500 max-md:hidden">Repositories</p>
        )}

        {repositories.map((repository) => {
          const active = repository.id === activeId

          return (
            <div key={repository.id}>
              <Link
                to={`/repositories/${repository.id}/assistant`}
                title={repository.name}
                className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] hover:bg-slate-800/60 max-md:justify-center ${
                  active ? 'font-semibold text-white' : 'text-slate-300'
                }`}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-slate-700 text-[10px] uppercase text-white">
                  {repository.name[0]}
                </span>
                <span className="truncate max-md:hidden">{repository.name}</span>
              </Link>

              {active && (
                <div className="space-y-0.5 pl-4 max-md:pl-0">
                  {VIEWS.map(({ path, label, icon: Icon }) => (
                    <NavLink
                      key={label}
                      to={`/repositories/${repository.id}${path}`}
                      end
                      title={label}
                      className={itemClass}
                    >
                      <Icon size={14} className="shrink-0" />
                      <span className="max-md:hidden">{label}</span>
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      <div className="flex items-center gap-2.5 border-t border-slate-800 p-3 max-md:flex-col">
        {user?.avatarUrl && <img src={user.avatarUrl} alt="" className="h-6 w-6 rounded-full" />}
        <span className="min-w-0 flex-1 truncate text-[13px] text-slate-300 max-md:hidden">
          {user?.githubLogin}
        </span>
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
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-800 hover:text-white"
        >
          <LogOut size={14} />
        </button>
      </div>
    </aside>
  )
}

export default function AppLayout() {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-950 text-slate-200">
      <Sidebar />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  )
}
