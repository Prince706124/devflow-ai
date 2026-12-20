import { Navigate } from 'react-router'
import { Bot,Sparkles } from 'lucide-react'
import { Github } from 'lucide-brands'

import { useAuth } from '../features/auth/AuthContext'

export default function Login() {
  const { status, login } = useAuth()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        Checking session...
      </div>
    )
  }

  if (status === 'authenticated') {
    return <Navigate to="/dashboard" replace />
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4">

      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">

        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500">
          <Bot size={30} className="text-white" />
        </div>

        <div className="mb-3 flex items-center justify-center gap-2">
          <Sparkles size={18} className="text-indigo-400" />

          <h1 className="text-2xl font-bold text-white">
            DevFlow AI
          </h1>
        </div>

        <p className="mb-8 text-sm leading-6 text-slate-400">
          Your AI-powered GitHub developer assistant.
          Understand repositories, investigate issues,
          and automate development workflows.
        </p>

        <button
          type="button"
          onClick={login}
          className="flex w-full items-center justify-center gap-3 rounded-xl bg-white px-5 py-3 font-semibold text-slate-950 transition hover:bg-slate-200"
        >
          <Github size={20} />
          Continue with GitHub
        </button>

        <p className="mt-5 text-xs text-slate-500">
          Secure authentication powered by GitHub.
        </p>

      </div>
    </div>
  )
}