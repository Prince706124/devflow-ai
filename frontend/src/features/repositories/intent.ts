// Decides what a chat message asks for. Plain rules instead of a model call,
// which would add a minute on CPU; the mode picker overrides a wrong guess.
export type Intent = 'ask' | 'investigate' | 'edit'

const POLITE = /^(?:(?:ok(?:ay)?|yes|now|so|please|can you|could you)[,\s]+)*/i
const EDIT = /^(fix|change|add|remove|delete|update|rename|refactor|implement|replace|create|apply|make|do it|go ahead)\b/i
const QUESTION = /^(how|what|where|why|which|who|explain|show|describe|does|is|are)\b/i
const FOLLOW_UP = /^(fix (it|this|that)|make (the |these |those )?(changes?|fix)|apply (it|this|that|the (changes?|fix))|do it|go ahead)\b/i

const strip = (message: string) => message.trim().replace(POLITE, '')

export function detectIntent(message: string): Intent {
  const text = strip(message)

  if (EDIT.test(text)) return 'edit'
  if (QUESTION.test(text)) return 'ask'
  return 'investigate'
}

// "make the changes" refers to the problem analyzed just before.
export const isFollowUp = (message: string) => FOLLOW_UP.test(strip(message))

export function issueNumber(message: string): number | null {
  const match = message.match(/(?:\bissue\s*#?|^\s*#)(\d+)\b/i)
  return match ? Number(match[1]) : null
}

export function toProblem(message: string) {
  const number = issueNumber(message)

  if (number) return { mode: 'github_issue' as const, issueNumber: number }

  const text = message.trim()

  return {
    mode: 'custom' as const,
    title: text.split('\n')[0]!.slice(0, 200),
    description: text.slice(0, 5000),
    stackTrace: text.slice(5000, 13000),
  }
}
