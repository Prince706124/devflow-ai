
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'

import type { ReactNode } from 'react'
import axios from 'axios'
import { api } from '../../lib/api'

export interface AuthUser {
  id: string
  githubLogin: string
  displayName: string | null
  avatarUrl: string | null
}

type AuthStatus =
  | 'loading'
  | 'authenticated'
  | 'unauthenticated'
  | 'error'

interface AuthContextType {
  user: AuthUser | null
  status: AuthStatus
  login: () => void
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(
  undefined
)

export function AuthProvider({
  children,
}: {
  children: ReactNode
}) {
  const [user, setUser] = useState<AuthUser | null>(null)

  const [status, setStatus] = useState<AuthStatus>('loading')

  // Check whether a valid session exists
  const refreshUser = useCallback(async () => {
    setStatus('loading')

    try {
      const response = await api.get<{
        success: boolean
        data: AuthUser
      }>('/auth/me')

      setUser(response.data.data)
      setStatus('authenticated')
    } catch (error) {
      setUser(null)

      if (
        axios.isAxiosError(error) &&
        error.response?.status === 401
      ) {
        setStatus('unauthenticated')
      } else {
        setStatus('error')
      }
    }
  }, [])

  // Check session when application starts
  useEffect(() => {
    void refreshUser()
  }, [refreshUser])

  // Start GitHub OAuth flow
  const login = () => {
    window.location.assign(
      `${import.meta.env.VITE_API_URL}/auth/github`
    )
  }

  // End DevFlow AI session
  const logout = async () => {
    await api.post('/auth/logout')

    setUser(null)
    setStatus('unauthenticated')
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// Access authentication state from any component
export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error(
      'useAuth must be used inside AuthProvider'
    )
  }

  return context
}
