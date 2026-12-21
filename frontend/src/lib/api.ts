import axios from 'axios'

export function errorMessage(error: unknown, fallback: string) {
  return (
    (axios.isAxiosError<{ message?: string }>(error) &&
      error.response?.data.message) ||
    fallback
  )
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,

  withCredentials: true,

  headers: {
    'Content-Type': 'application/json',
  },
})