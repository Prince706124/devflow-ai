
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
} from 'lucide-react'
import { api } from '../../lib/api'

interface GitTreeEntry {
  path: string
  type: 'blob' | 'tree'
  sha: string
  size: number | null
}

interface RepositoryTree {
  repository: {
    id: string
    name: string
    fullName: string
    defaultBranch: string
  }
  treeSha: string
  truncated: boolean
  entries: GitTreeEntry[]
}

interface ApiResponse {
  success: boolean
  data: RepositoryTree
}

interface TreeNode {
  name: string
  path: string
  type: 'blob' | 'tree'
  sha: string
  size: number | null
  children: TreeNode[]
}

interface FileApiResponse {
  success: boolean
  data: {
    kind: 'text' | 'binary'
    path: string
    sha: string
    size: number
    content?: string
  }
}

// Convert GitHub's flat paths into a nested folder structure.
function buildTree(entries: GitTreeEntry[]): TreeNode[] {
  const root: TreeNode = {
    name: '',
    path: '',
    type: 'tree',
    sha: '',
    size: null,
    children: [],
  }

  for (const entry of entries) {
    const parts = entry.path.split('/')
    let current = root

    parts.forEach((part, index) => {
      const isLast = index === parts.length - 1
      const path = parts.slice(0, index + 1).join('/')

      let node = current.children.find(
        (child) => child.name === part
      )

      if (!node) {
        node = {
          name: part,
          path,
          type: isLast ? entry.type : 'tree',
          sha: isLast ? entry.sha : '',
          size: isLast ? entry.size : null,
          children: [],
        }

        current.children.push(node)
      } else if (isLast) {
        node.type = entry.type
        node.sha = entry.sha
        node.size = entry.size
      }

      current = node
    })
  }

  // Show folders first, followed by files.
  function sortNodes(nodes: TreeNode[]) {
    nodes.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'tree' ? -1 : 1
      }

      return a.name.localeCompare(b.name)
    })

    nodes.forEach((node) => sortNodes(node.children))
  }

  sortNodes(root.children)

  return root.children
}

interface TreeNodeRowProps {
  node: TreeNode
  selectedPath: string | null
  onSelect: (node: TreeNode) => void
}

function TreeNodeRow({
  node,
  selectedPath,
  onSelect,
}: TreeNodeRowProps) {
  const isDirectory = node.type === 'tree'

  const [isOpen, setIsOpen] = useState(
    node.path.split('/').length === 1
  )

  if (isDirectory) {
    return (
      <div>
        <button
          onClick={() => setIsOpen((previous) => !previous)}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-300 hover:bg-slate-800"
        >
          {isOpen ? (
            <ChevronDown size={15} />
          ) : (
            <ChevronRight size={15} />
          )}

          {isOpen ? (
            <FolderOpen size={17} className="text-indigo-400" />
          ) : (
            <Folder size={17} className="text-indigo-400" />
          )}

          <span>{node.name}</span>
        </button>

        {isOpen && (
          <div className="ml-4 border-l border-slate-800 pl-2">
            {node.children.map((child) => (
              <TreeNodeRow
                key={child.path}
                node={child}
                selectedPath={selectedPath}
                onSelect={onSelect}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <button
      onClick={() => onSelect(node)}
      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
        selectedPath === node.path
          ? 'bg-indigo-500/15 text-indigo-300'
          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
      }`}
    >
      <FileCode2 size={16} />
      <span>{node.name}</span>
    </button>
  )
}

export default function RepositoryExplorer() {
  const { repositoryId } = useParams()
  const navigate = useNavigate()

  const [repositoryTree, setRepositoryTree] =
    useState<RepositoryTree | null>(null)

  const [selectedFile, setSelectedFile] =
    useState<TreeNode | null>(null)
    const [fileContent, setFileContent] = useState<string | null>(null)
    const [fileLoading, setFileLoading] = useState(false)
    const [fileError, setFileError] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [indexing, setIndexing] = useState(false)
const [indexMessage, setIndexMessage] = useState<string | null>(null)
const [indexError, setIndexError] = useState<string | null>(null)

  async function handleIndexRepository() {
    if (!repositoryId) return

    try {
      setIndexing(true)
      setIndexMessage(null)
      setIndexError(null)

      const response = await api.post<{
        success: boolean
        data: {
          indexedFiles: number
          chunksIndexed: number
          sourceFilesFound: number
          failedOrSkipped: number
          warnings: string[]
        }
      }>(`/analysis/repositories/${repositoryId}/index`)

      const result = response.data.data

      setIndexMessage(
  `Indexed ${result.indexedFiles} files and ${result.chunksIndexed} code chunks.`
)

      if (result.warnings.length > 0) {
        setIndexMessage((previous) =>
          `${previous} Warnings: ${result.warnings.join(' ')}`
        )
      }
    } catch (err) {
      console.error('Repository indexing failed:', err)

      const apiError = err as {
        response?: {
          data?: {
            message?: string
          }
        }
      }

      setIndexError(
        apiError.response?.data?.message ??
        'Repository indexing failed.'
      )
    } finally {
      setIndexing(false)
    }
  }

  useEffect(() => {
    let cancelled = false

    async function loadRepositoryTree() {
      if (!repositoryId) {
        setError('Repository ID is missing.')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        const response = await api.get<ApiResponse>(
          `/github/repositories/${repositoryId}/tree`
        )

        if (!cancelled) {
          setRepositoryTree(response.data.data)
          setSelectedFile(null)
        }
      } catch (err) {
        console.error('Failed to load repository tree:', err)

        if (!cancelled) {
          setError('Unable to load repository structure.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadRepositoryTree()

    return () => {
      cancelled = true
    }
  }, [repositoryId, reloadKey])

  const treeNodes = useMemo(
    () =>
      repositoryTree
        ? buildTree(repositoryTree.entries)
        : [],
    [repositoryTree]
  )

  async function handleSelectFile(node: TreeNode) {
  if (!repositoryId) return

  setSelectedFile(node)
  setFileContent(null)
  setFileError(null)
  setFileLoading(true)

  try {
    const response = await api.get<FileApiResponse>(
      `/github/repositories/${repositoryId}/files/${node.sha}`
    )

    const file = response.data.data

    if (file.kind === 'binary') {
      setFileError('This is a binary file and cannot be previewed as source code.')
    } else {
      setFileContent(file.content ?? '')
    }
  } catch (err) {
    console.error('Failed to fetch file content:', err)

    const apiError = err as {
      response?: {
        data?: {
          message?: string
        }
      }
    }

    setFileError(
      apiError.response?.data?.message ??
      'Unable to load file content.'
    )
  } finally {
    setFileLoading(false)
  }
}

  return (
    <div className="space-y-6">
      <div>
        <button
          onClick={() => navigate('/repositories')}
          className="mb-4 flex items-center gap-2 text-sm text-slate-400 hover:text-white"
        >
          <ArrowLeft size={16} />
          Back to repositories
        </button>

        <h2 className="text-2xl font-bold text-white">
          {repositoryTree?.repository.name ?? 'Repository Explorer'}
        </h2>

        <p className="mt-2 text-sm text-slate-400">
          {repositoryTree?.repository.fullName}
        </p>
      </div>
      {indexMessage && (
        <p role="status" className="mt-3 text-sm text-emerald-400">
          {indexMessage}
        </p>
      )}
      {indexError && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {indexError}
        </p>
      )}

      <button
  onClick={() =>
    navigate(`/repositories/${repositoryId}/dependencies`)
  }
  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
>
  View Dependency Graph
</button>
<button
  onClick={() =>
    navigate(`/repositories/${repositoryId}/issues/investigate`)
  }
  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
>
  Investigate a Bug
</button>
<button
  onClick={() =>
    navigate(`/repositories/${repositoryId}/assistant`)
  }
  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
>
  Ask about Repository
</button>
<button
  onClick={handleIndexRepository}
  disabled={indexing}
  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
>
  {indexing ? 'Indexing Repository...' : 'Index Repository'}
</button>

      {loading ? (
        <p className="py-12 text-center text-slate-400">
          Loading repository structure...
        </p>
      ) : error ? (
        <div className="rounded-xl border border-red-500/20 p-6 text-center">
          <p className="text-red-400">{error}</p>

          <button
            onClick={() => setReloadKey((key) => key + 1)}
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white"
          >
            Retry
          </button>
        </div>
      ) : repositoryTree ? (
        <>
          {repositoryTree.truncated && (
            <p className="text-sm text-amber-400">
              GitHub returned a partial file tree because the
              repository exceeds the API response limit.
            </p>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* File explorer */}
            <div className="min-h-[450px] rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
              <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="font-semibold text-white">
                  Files and folders
                </h3>

                <span className="text-xs text-slate-500">
                  {repositoryTree.entries.length} items
                </span>
              </div>

              {treeNodes.length === 0 ? (
                <p className="py-8 text-sm text-slate-500">
                  This repository is empty.
                </p>
              ) : (
                treeNodes.map((node) => (
                  <TreeNodeRow
                    key={node.path}
                    node={node}
                    selectedPath={selectedFile?.path ?? null}
                    onSelect={handleSelectFile}
                    />
                ))
              )}
            </div>

            {/* Selected file information */}
            <div className="min-h-[300px] rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
              {selectedFile ? (
  <>
    <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
      <div>
        <h3 className="font-semibold text-white">
          {selectedFile.name}
        </h3>

        <p className="mt-2 break-all text-xs text-slate-400">
          {selectedFile.path}
        </p>
      </div>

      <span className="shrink-0 text-xs text-slate-500">
        {selectedFile.size ?? 'Unknown'} bytes
      </span>
    </div>

    {fileLoading ? (
      <p className="py-10 text-center text-slate-400">
        Fetching source code from GitHub...
      </p>
    ) : fileError ? (
      <div className="mt-5 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
        <p className="text-sm text-amber-400">
          {fileError}
        </p>
      </div>
    ) : fileContent !== null ? (
      <div className="mt-5 max-h-[600px] overflow-auto rounded-xl border border-slate-800 bg-slate-950">
        <div className="border-b border-slate-800 px-4 py-2 text-xs text-slate-500">
          Source code preview
        </div>

        <pre className="p-4 text-sm leading-6 text-slate-300">
          <code>{fileContent}</code>
        </pre>
      </div>
    ) : null}
  </>
) : (
  <div className="flex h-full min-h-[250px] items-center justify-center text-center">
    <div>
      <FileCode2
        size={32}
        className="mx-auto mb-3 text-slate-600"
      />

      <p className="font-medium text-slate-300">
        Select a file
      </p>

      <p className="mt-2 text-sm text-slate-500">
        Choose a file from the explorer to view its contents.
      </p>
    </div>
  </div>
)}
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}