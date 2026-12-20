
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { App } from 'octokit'

import { env } from './env.js'

// Read the downloaded GitHub App private key
const privateKeyPath = resolve(
  process.cwd(),
  env.GITHUB_APP_PRIVATE_KEY_PATH
)

const privateKey = readFileSync(privateKeyPath, 'utf8')

// Initialize our registered GitHub App
export const githubApp = new App({
  appId: env.GITHUB_APP_ID,
  privateKey,
})
