
import { prisma } from '../../config/prisma.js'
import { githubApp } from '../../config/github-app.js'

interface AuthenticatedGithubUser {
  id: string
  githubUserId: string
}

export async function syncGithubInstallation(
  installationId: number,
  user: AuthenticatedGithubUser
) {
  // 1. Verify the installation belongs to our GitHub App.
  // This endpoint requires GitHub App authentication.
  const { data: installation } =
    await githubApp.octokit.request(
      'GET /app/installations/{installation_id}',
      {
        installation_id: installationId,
      }
    )

  const account = installation.account

// Verify that this account has the expected GitHub
// user/organization account structure.
if (!account || !('login' in account)) {
  return {
    success: false as const,
    status: 403,
    message: 'Unsupported GitHub installation account.',
  }
}

// Verify that the installation belongs to the logged-in user.
if (String(account.id) !== user.githubUserId) {
  return {
    success: false as const,
    status: 403,
    message: 'Installation does not belong to this user.',
  }
}

// Our current MVP supports personal accounts only.
if (installation.target_type !== 'User') {
  return {
    success: false as const,
    status: 403,
    message: 'Organization installations are not supported yet.',
  }
}

const accountLogin = account.login
const accountType = installation.target_type

  // 3. Prevent another DevFlow user from claiming
  // an installation already associated with someone else.
  const installationKey = String(installation.id)

  const existingInstallation =
    await prisma.gitHubInstallation.findUnique({
      where: {
        githubInstallationId: installationKey,
      },
    })

  if (
    existingInstallation &&
    existingInstallation.userId !== user.id
  ) {
    return {
      success: false as const,
      status: 409,
      message: 'This installation is already connected to another account.',
    }
  }

  // 4. Save or update the installation.
  const savedInstallation =
    await prisma.gitHubInstallation.upsert({
      where: {
        githubInstallationId: installationKey,
      },

      update: {
        accountLogin: account.login,
        accountType: account.type,
      },

      create: {
        githubInstallationId: installationKey,
        accountLogin: account.login,
        accountType: account.type,
        userId: user.id,
      },
    })

  // 5. Obtain an authenticated Octokit client
  // for this particular installation.
  const installationOctokit =
    await githubApp.getInstallationOctokit(installationId)

  // 6. Retrieve every repository accessible to this installation.
  const githubRepositories =
    await installationOctokit.paginate(
      'GET /installation/repositories',
      {
        per_page: 100,
      }
    )

  // 7. Save repository metadata in PostgreSQL.
  const repositoryOperations = githubRepositories.map(
    (repository) =>
      prisma.repository.upsert({
        where: {
          githubRepositoryId: String(repository.id),
        },

        update: {
          name: repository.name,
          fullName: repository.full_name,
          ownerLogin: repository.owner.login,
          defaultBranch: repository.default_branch || 'main',
          htmlUrl: repository.html_url,
          isPrivate: repository.private,
          installationId: savedInstallation.id,
        },

        create: {
          githubRepositoryId: String(repository.id),
          name: repository.name,
          fullName: repository.full_name,
          ownerLogin: repository.owner.login,
          defaultBranch: repository.default_branch || 'main',
          htmlUrl: repository.html_url,
          isPrivate: repository.private,
          installationId: savedInstallation.id,
        },
      })
  )

  // Avoid running an empty batch.
  if (repositoryOperations.length > 0) {
    await prisma.$transaction(repositoryOperations)
  }

  return {
    success: true as const,
    account: account.login,
    installationId: installationKey,
    repositoriesSynced: githubRepositories.length,
  }
}

// Retrieve repositories belonging to the authenticated user.
export async function getUserRepositories(userId: string) {
  return prisma.repository.findMany({
    where: {
      installation: {
        userId,
      },
    },

    select: {
      id: true,
      githubRepositoryId: true,
      name: true,
      fullName: true,
      ownerLogin: true,
      defaultBranch: true,
      htmlUrl: true,
      isPrivate: true,
      createdAt: true,
    },

    orderBy: {
      updatedAt: 'desc',
    },
  })
}

export async function fetchRepositoryTree(
  userId: string,
  repositoryId: string
) {
  // 1. Find the repository and verify that it belongs
  //    to the currently authenticated DevFlow user.
  const repository = await prisma.repository.findFirst({
    where: {
      id: repositoryId,
      installation: {
        is: {
          userId,
        },
      },
    },
    select: {
      id: true,
      name: true,
      fullName: true,
      ownerLogin: true,
      defaultBranch: true,
      installation: {
        select: {
          githubInstallationId: true,
        },
      },
    },
  })

  // Don't reveal whether a repository belonging to
  // another user exists.
  if (!repository) {
    return null
  }

  // 2. Get an authenticated Octokit client for this
  //    repository's GitHub App installation.
  const installationId = Number(
    repository.installation.githubInstallationId
  )

  if (!Number.isSafeInteger(installationId)) {
    throw new Error('Invalid GitHub installation ID')
  }

  const installationOctokit =
    await githubApp.getInstallationOctokit(installationId)

  // 3. Fetch the recursive Git tree from GitHub.
  const { data } = await installationOctokit.request(
    'GET /repos/{owner}/{repo}/git/trees/{tree_sha}',
    {
      owner: repository.ownerLogin,
      repo: repository.name,
      tree_sha: repository.defaultBranch,
      recursive: '1',
    }
  )

  // 4. Return only the information our frontend needs.
  return {
    repository: {
      id: repository.id,
      name: repository.name,
      fullName: repository.fullName,
      defaultBranch: repository.defaultBranch,
    },
    treeSha: data.sha,
    truncated: data.truncated,
    entries: data.tree.map((entry) => ({
      path: entry.path,
      type: entry.type,
      sha: entry.sha,
      size: entry.size ?? null,
    })),
  }
}

const MAX_PREVIEW_SIZE = 512 * 1024 // 512 KB

export async function fetchRepositoryFileContent(
  userId: string,
  repositoryId: string,
  fileSha: string
) {
  // 1. Validate the Git object SHA.
  if (!/^[a-f0-9]{40}$/i.test(fileSha)) {
    return null
  }

  // 2. Find the repository and verify ownership.
  const repository = await prisma.repository.findFirst({
    where: {
      id: repositoryId,
      installation: {
        is: {
          userId,
        },
      },
    },
    select: {
      name: true,
      ownerLogin: true,
      defaultBranch: true,
      installation: {
        select: {
          githubInstallationId: true,
        },
      },
    },
  })

  if (!repository) {
    return null
  }

  // 3. Obtain the installation-authenticated GitHub client.
  const installationId = Number(
    repository.installation.githubInstallationId
  )

  if (!Number.isSafeInteger(installationId)) {
    throw new Error('Invalid GitHub installation ID')
  }

  const installationOctokit =
    await githubApp.getInstallationOctokit(installationId)

  const repoDetails = {
    owner: repository.ownerLogin,
    repo: repository.name,
  }

  // 4. Verify that this SHA is a file in the current
  //    default branch, not an arbitrary Git object.
  const { data: treeData } = await installationOctokit.request(
    'GET /repos/{owner}/{repo}/git/trees/{tree_sha}',
    {
      ...repoDetails,
      tree_sha: repository.defaultBranch,
      recursive: '1',
    }
  )

  const fileEntry = treeData.tree.find(
    (entry) => entry.type === 'blob' && entry.sha === fileSha
  )

  if (!fileEntry) {
    return null
  }

  // 5. Don't retrieve very large files for browser preview.
  const fileSize = fileEntry.size ?? 0

  if (fileSize > MAX_PREVIEW_SIZE) {
    return {
      kind: 'too_large' as const,
      path: fileEntry.path,
      size: fileSize,
      maxSize: MAX_PREVIEW_SIZE,
    }
  }

  // 6. Fetch the actual Git blob.
  const { data: blob } = await installationOctokit.request(
    'GET /repos/{owner}/{repo}/git/blobs/{file_sha}',
    {
      ...repoDetails,
      file_sha: fileSha,
    }
  )

  if (blob.encoding !== 'base64') {
    throw new Error('Unsupported GitHub file encoding')
  }

  // 7. Decode Base64 into bytes.
  const buffer = Buffer.from(
    blob.content.replace(/\s/g, ''),
    'base64'
  )

  // 8. Detect common binary content.
  if (buffer.includes(0)) {
    return {
      kind: 'binary' as const,
      path: fileEntry.path,
      size: blob.size,
      sha: blob.sha,
    }
  }

  // 9. Decode UTF-8 strictly. Binary data may not be
  //    valid UTF-8, so handle that separately.
  let content: string

  try {
    content = new TextDecoder('utf-8', {
      fatal: true,
    }).decode(buffer)
  } catch {
    return {
      kind: 'binary' as const,
      path: fileEntry.path,
      size: blob.size,
      sha: blob.sha,
    }
  }

  return {
    kind: 'text' as const,
    path: fileEntry.path,
    size: blob.size,
    sha: blob.sha,
    content,
  }
}
