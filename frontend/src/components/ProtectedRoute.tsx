import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../features/auth/AuthContext'

export default function ProtectedRoute() {
  const { status, refreshUser } = useAuth()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-400">
        Checking authentication...
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 text-white">
        <p>Unable to connect to DevFlow AI backend.</p>

        <button
          onClick={() => void refreshUser()}
          className="rounded-lg bg-indigo-500 px-4 py-2"
        >
          Retry
        </button>
      </div>
    )
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}