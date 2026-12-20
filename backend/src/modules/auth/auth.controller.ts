
import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'

import type { Request, Response, NextFunction } from 'express'

import { env } from '../../config/env.js'

import {
  exchangeGithubCode,
  getGithubProfile,
  findOrCreateUser,
  createSession,
  findUserBySession,
  deleteSession,
} from './auth.service.js'

const CALLBACK_PATH = '/api/auth/github/callback'

const OAUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  signed: true,
  maxAge: 10 * 60 * 1000,
  path: CALLBACK_PATH,
}

const OAUTH_CLEAR_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: CALLBACK_PATH,
}

const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000,
}

function clearOAuthCookies(res: Response) {
  res.clearCookie('github_oauth_state', OAUTH_CLEAR_OPTIONS)
  res.clearCookie('github_code_verifier', OAUTH_CLEAR_OPTIONS)
}

function clearSessionCookie(res: Response) {
  res.clearCookie('devflow_session', SESSION_COOKIE_OPTIONS)
}

function compareStrings(a: string, b: string) {
  const first = Buffer.from(a)
  const second = Buffer.from(b)

  return (
    first.length === second.length &&
    timingSafeEqual(first, second)
  )
}

// Step 1: Start GitHub authorization
export function startGithubLogin(
  _req: Request,
  res: Response
) {
  // Generate random CSRF state
  const state = randomBytes(32).toString('base64url')

  // Generate PKCE verifier
  const codeVerifier = randomBytes(32).toString('base64url')

  // Generate SHA-256 challenge
  const codeChallenge = createHash('sha256')
    .update(codeVerifier)
    .digest('base64url')

  // Store state and verifier in signed HttpOnly cookies
  res.cookie('github_oauth_state', state, OAUTH_COOKIE_OPTIONS)

  res.cookie(
    'github_code_verifier',
    codeVerifier,
    OAUTH_COOKIE_OPTIONS
  )

  // Build GitHub authorization URL
  const githubURL = new URL(
    'https://github.com/login/oauth/authorize'
  )

  githubURL.searchParams.set(
    'client_id',
    env.GITHUB_CLIENT_ID
  )

  githubURL.searchParams.set(
    'redirect_uri',
    env.GITHUB_CALLBACK_URL
  )

  githubURL.searchParams.set('state', state)

  githubURL.searchParams.set(
    'code_challenge',
    codeChallenge
  )

  githubURL.searchParams.set(
    'code_challenge_method',
    'S256'
  )

  res.redirect(githubURL.toString())
}

// Step 2: GitHub redirects back here
export async function githubCallback(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const code =
      typeof req.query.code === 'string'
        ? req.query.code
        : ''

    const returnedState =
      typeof req.query.state === 'string'
        ? req.query.state
        : ''

    const storedState = req.signedCookies?.github_oauth_state

    const codeVerifier =
      req.signedCookies?.github_code_verifier

    // Clear temporary OAuth cookies
    clearOAuthCookies(res)

    // Handle user cancellation
    if (req.query.error) {
      res.status(400).json({
        success: false,
        message: 'GitHub authorization was cancelled',
      })
      return
    }

    // Validate state and PKCE verifier
    if (
      !code ||
      typeof storedState !== 'string' ||
      typeof codeVerifier !== 'string' ||
      !returnedState ||
      !compareStrings(returnedState, storedState)
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid or expired GitHub authorization',
      })
      return
    }

    // Exchange authorization code
    const accessToken = await exchangeGithubCode(
      code,
      codeVerifier
    )

    // Fetch authenticated GitHub profile
    const githubProfile = await getGithubProfile(accessToken)

    // Create or retrieve DevFlow user
    const user = await findOrCreateUser(githubProfile)

    // Create our own application session
    const session = await createSession(user.id)

    // Send session token through HttpOnly cookie
    res.cookie(
      'devflow_session',
      session.sessionToken,
      SESSION_COOKIE_OPTIONS
    )

    // Redirect to frontend
    res.redirect(`${env.FRONTEND_URL}/dashboard`)
  } catch (error) {
    next(error)
  }
}

// Step 3: Get currently logged-in user
export async function getCurrentUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.devflow_session

    if (typeof token !== 'string') {
      res.status(401).json({
        success: false,
        message: 'Not authenticated',
      })
      return
    }

    const user = await findUserBySession(token)

    if (!user) {
      clearSessionCookie(res)

      res.status(401).json({
        success: false,
        message: 'Session expired or invalid',
      })
      return
    }

    res.status(200).json({
      success: true,
      data: {
        id: user.id,
        githubLogin: user.githubLogin,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
      },
    })
  } catch (error) {
    next(error)
  }
}

// Step 4: Logout
export async function logout(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.devflow_session

    if (typeof token === 'string') {
      await deleteSession(token)
    }

    clearSessionCookie(res)

    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    })
  } catch (error) {
    next(error)
  }
}
