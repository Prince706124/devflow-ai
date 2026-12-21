
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
} from 'lucide-react'
import { api } from '../../lib/api'
import { PageHeader } from '../../components/AppLayout'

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
          className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[13px] text-slate-300 hover:bg-slate-800"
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
          <div className="ml-3.5 border-l border-slate-800 pl-1.5">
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
      className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[13px] ${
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

  const message = indexError ?? indexMessage

  return (
    <>
      <PageHeader
        title={repositoryTree?.repository.name ?? 'Files'}
        subtitle={repositoryTree?.repository.fullName}
      >
        <button
          onClick={handleIndexRepository}
          disabled={indexing}
          title="Let the assistant search the latest code"
          className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          {indexing ? 'Indexing…' : 'Index repository'}
        </button>
      </PageHeader>

      {message && (
        <p
          role={indexError ? 'alert' : 'status'}
          className={`border-b border-slate-800 px-5 py-2 text-xs ${indexError ? 'text-red-400' : 'text-emerald-400'}`}
        >
          {message}
        </p>
      )}

      {loading ? (
        <p className="p-10 text-center text-sm text-slate-400">Loading repository…</p>
      ) : error ? (
        <div className="p-10 text-center">
          <p className="text-sm text-red-400">{error}</p>
          <button
            onClick={() => setReloadKey((key) => key + 1)}
            className="mt-3 rounded-md bg-slate-800 px-3 py-1.5 text-xs text-white"
          >
            Retry
          </button>
        </div>
      ) : repositoryTree ? (
        <div className="flex min-h-0 flex-1">
          <div className="w-72 shrink-0 overflow-auto border-r border-slate-800 p-2 max-lg:w-52">
            {repositoryTree.truncated && (
              <p className="px-2 pb-2 text-xs text-amber-400">
                GitHub returned a partial file tree for this large repository.
              </p>
            )}

            {treeNodes.length === 0 ? (
              <p className="p-2 text-xs text-slate-500">This repository is empty.</p>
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

          <div className="flex min-w-0 flex-1 flex-col">
            {!selectedFile ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-slate-500">
                <FileCode2 size={28} />
                Select a file to read it
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2 font-mono text-xs">
                  <span className="truncate text-slate-300">{selectedFile.path}</span>
                  <span className="shrink-0 text-slate-500">{selectedFile.size ?? '?'} bytes</span>
                </div>

                {fileLoading ? (
                  <p className="p-6 text-sm text-slate-400">Loading file…</p>
                ) : fileError ? (
                  <p className="p-6 text-sm text-amber-400">{fileError}</p>
                ) : fileContent !== null ? (
                  <div className="flex-1 overflow-auto py-3 font-mono text-[13px] leading-5">
                    <div className="flex min-w-max">
                      <pre aria-hidden className="select-none px-4 text-right text-slate-600">
                        {fileContent.split('\n').map((_, index) => index + 1).join('\n')}
                      </pre>
                      <pre className="pr-6 text-slate-300">
                        <code>{fileContent}</code>
                      </pre>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  )
}
