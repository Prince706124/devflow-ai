import { rateLimit } from 'express-rate-limit'

// Model calls and test runs are expensive; limit them per signed-in user.
export const aiRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (_req, res) => res.locals.user.id,
  message: { success: false, message: 'Too many requests. Try again in a few minutes.' },
})

// Separate, so terminal use doesn't consume the AI quota.
export const terminalRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (_req, res) => res.locals.user.id,
  message: { success: false, message: 'Too many commands. Try again in a few minutes.' },
})
