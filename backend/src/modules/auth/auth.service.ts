
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'

import { prisma } from '../../config/prisma.js'
import { env } from '../../config/env.js'

// Validate GitHub's token response
const githubTokenSchema = z.object({
  access_token: z.string().min(1),
})

// Validate GitHub's user profile
const githubProfileSchema = z.object({
  id: z.number().int(),
  login: z.string().min(1),
  name: z.string().nullable().optional(),
  avatar_url: z.string().url(),
})

// Exchange authorization code for a GitHub user token
export async function exchangeGithubCode(
  code: string,
  codeVerifier: string
) {
  const params = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    client_secret: env.GITHUB_CLIENT_SECRET,
    code,
    redirect_uri: env.GITHUB_CALLBACK_URL,
    code_verifier: codeVerifier,
  })

  const response = await fetch(
    'https://github.com/login/oauth/access_token',
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    }
  )

  const payload: unknown = await response.json()
  const parsed = githubTokenSchema.safeParse(payload)

  if (!response.ok || !parsed.success) {
    throw new Error('GitHub token exchange failed')
  }

  return parsed.data.access_token
}

// Retrieve authenticated GitHub user
export async function getGithubProfile(accessToken: string) {
  const response = await fetch('https://api.github.com/user', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${accessToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  })

  if (!response.ok) {
    throw new Error('Failed to fetch GitHub user profile')
  }

  const payload: unknown = await response.json()
  const parsed = githubProfileSchema.safeParse(payload)

  if (!parsed.success) {
    throw new Error('Invalid GitHub profile response')
  }

  return parsed.data
}

// Find existing user or create a new user
export async function findOrCreateUser(
  githubProfile: Awaited<ReturnType<typeof getGithubProfile>>
) {
  return prisma.user.upsert({
    where: {
      githubUserId: String(githubProfile.id),
    },

    update: {
      githubLogin: githubProfile.login,
      displayName: githubProfile.name ?? null,
      avatarUrl: githubProfile.avatar_url,
    },

    create: {
      githubUserId: String(githubProfile.id),
      githubLogin: githubProfile.login,
      displayName: githubProfile.name ?? null,
      avatarUrl: githubProfile.avatar_url,
    },
  })
}

// Create DevFlow AI session
export async function createSession(userId: string) {
  const sessionToken = randomBytes(32).toString('base64url')

  const tokenHash = createHash('sha256')
    .update(sessionToken)
    .digest('hex')

  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  )

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
  })

  return {
    sessionToken,
    expiresAt,
  }
}

// Find user using session cookie
export async function findUserBySession(sessionToken: string) {
  const tokenHash = createHash('sha256')
    .update(sessionToken)
    .digest('hex')

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  })

  if (!session) {
    return null
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({
      where: { id: session.id },
    })

    return null
  }

  return session.user
}

// Delete session during logout
export async function deleteSession(sessionToken: string) {
  const tokenHash = createHash('sha256')
    .update(sessionToken)
    .digest('hex')

  await prisma.session.deleteMany({
    where: { tokenHash },
  })
}
