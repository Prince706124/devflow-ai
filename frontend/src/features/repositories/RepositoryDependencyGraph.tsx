
import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  useNodesState,
  useEdgesState,
  type Node,
  type NodeProps,
  type Edge,
} from '@xyflow/react'

import { FileCode2 } from 'lucide-react'
import { api } from '../../lib/api'
import { PageHeader } from '../../components/AppLayout'

interface GraphFile {
  id: string
  path: string
  analyzed: boolean
}

interface GraphEdge {
  from: string
  to: string
  line: number
  kind: string
}

interface ExternalImport {
  from: string
  source: string
  line: number
  kind: string
}

interface UnresolvedImport {
  from: string
  source: string
  line: number
  reason: string
}

interface AnalysisData {
  repository: {
    id: string
    name: string
    fullName: string
    defaultBranch: string
  }
  summary: {
    filesAnalyzed: number
    totalImports: number
    totalFunctions: number
    totalClasses: number
    totalInternalDependencies: number
    totalExternalDependencies: number
  }
  dependencyGraph: {
    nodes: GraphFile[]
    edges: GraphEdge[]
    externalImports: ExternalImport[]
    unresolvedImports: UnresolvedImport[]
  }
  warnings: string[]
}

interface AnalysisResponse {
  success: boolean
  data: AnalysisData
}

interface FileNodeData extends Record<string, unknown> {
  path: string
  analyzed: boolean
  dependencyCount: number
  importerCount: number
}

type FileFlowNode = Node<FileNodeData, 'file'>

function FileGraphNode({ data }: NodeProps<FileFlowNode>) {
  const fileName = data.path.split('/').pop() ?? data.path

  return (
    <div className="min-w-[230px] rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-xl">
      <Handle
        type="target"
        position={Position.Left}
        className="!h-3 !w-3 !border-2 !border-indigo-400 !bg-slate-900"
      />

      <div className="flex items-center gap-2">
        <FileCode2 size={18} className="shrink-0 text-indigo-400" />

        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">
            {fileName}
          </p>

          <p className="truncate text-xs text-slate-400">
            {data.path}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span
          className={`text-xs ${
            data.analyzed ? 'text-emerald-400' : 'text-amber-400'
          }`}
        >
          {data.analyzed ? 'Analyzed' : 'Not analyzed'}
        </span>

        <span className="text-xs text-slate-500">
          {data.dependencyCount} dependencies
        </span>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-indigo-400 !bg-slate-900"
      />
    </div>
  )
}

const nodeTypes = {
  file: FileGraphNode,
}

// Position nodes in layers according to dependency direction.
function buildGraphElements(graph: AnalysisData['dependencyGraph']) {
  const adjacency = new Map<string, string[]>()
  const inDegree = new Map<string, number>()
  const outDegree = new Map<string, number>()
  const levels = new Map<string, number>()

  for (const node of graph.nodes) {
    adjacency.set(node.id, [])
    inDegree.set(node.id, 0)
    outDegree.set(node.id, 0)
    levels.set(node.id, 0)
  }

  for (const edge of graph.edges) {
    if (
      !adjacency.has(edge.from) ||
      !adjacency.has(edge.to)
    ) {
      continue
    }

    adjacency.get(edge.from)!.push(edge.to)

    inDegree.set(
      edge.to,
      (inDegree.get(edge.to) ?? 0) + 1
    )

    outDegree.set(
      edge.from,
      (outDegree.get(edge.from) ?? 0) + 1
    )
  }

  // Topological traversal: start with files that aren't
  // imported by another file.
  const degree = new Map(inDegree)
  const queue = graph.nodes
    .filter((node) => degree.get(node.id) === 0)
    .map((node) => node.id)

  const processed = new Set<string>()

  while (queue.length > 0) {
    const current = queue.shift()!
    processed.add(current)

    for (const target of adjacency.get(current) ?? []) {
      levels.set(
        target,
        Math.max(
          levels.get(target) ?? 0,
          (levels.get(current) ?? 0) + 1
        )
      )

      degree.set(target, (degree.get(target) ?? 0) - 1)

      if (degree.get(target) === 0) {
        queue.push(target)
      }
    }
  }

  // Handle cyclic dependencies by putting remaining nodes
  // in a final layer.
  const finalLevel =
    Math.max(0, ...Array.from(levels.values())) + 1

  for (const node of graph.nodes) {
    if (!processed.has(node.id)) {
      levels.set(node.id, finalLevel)
    }
  }

  // Group files by layer.
  const groups = new Map<number, GraphFile[]>()

  for (const node of graph.nodes) {
    const level = levels.get(node.id) ?? 0
    const group = groups.get(level) ?? []

    group.push(node)
    groups.set(level, group)
  }

  const nodes: FileFlowNode[] = []

  for (const [level, group] of groups) {
    group.sort((a, b) => a.path.localeCompare(b.path))

    group.forEach((node, index) => {
      nodes.push({
        id: node.id,
        type: 'file',
        position: {
          x: level * 360,
          y: index * 150,
        },
        data: {
          path: node.path,
          analyzed: node.analyzed,
          dependencyCount: outDegree.get(node.id) ?? 0,
          importerCount: inDegree.get(node.id) ?? 0,
        },
      })
    })
  }

  const edges: Edge[] = graph.edges
    .filter(
      (edge) =>
        graph.nodes.some((node) => node.id === edge.from) &&
        graph.nodes.some((node) => node.id === edge.to)
    )
    .map((edge, index) => ({
      id: `dependency-${index}`,
      source: edge.from,
      target: edge.to,
      type: 'smoothstep',
      label: `line ${edge.line}`,
      markerEnd: {
        type: MarkerType.ArrowClosed,
      },
      style: {
        strokeWidth: 1.5,
      },
      labelStyle: {
        fill: '#94a3b8',
        fontSize: 10,
      },
    }))

  return { nodes, edges }
}

export default function RepositoryDependencyGraph() {
  const { repositoryId } = useParams()

  const [nodes, setNodes, onNodesChange] =
    useNodesState<FileFlowNode>([])

  const [edges, setEdges, onEdgesChange] =
    useEdgesState<Edge>([])

  const [analysis, setAnalysis] =
    useState<AnalysisData | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadAnalysis() {
      if (!repositoryId) {
        setError('Repository ID is missing.')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        const response = await api.get<AnalysisResponse>(
          `/analysis/repositories/${repositoryId}`
        )

        const result = response.data.data

        const graph = buildGraphElements(
          result.dependencyGraph
        )

        if (!cancelled) {
          setAnalysis(result)
          setNodes(graph.nodes)
          setEdges(graph.edges)
        }
      } catch (err) {
        console.error('Failed to load dependency graph:', err)

        if (!cancelled) {
          setError('Unable to analyze this repository.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadAnalysis()

    return () => {
      cancelled = true
    }
  }, [repositoryId, setNodes, setEdges])

  const externalPackages = [
    ...new Set(
      analysis?.dependencyGraph.externalImports.map(
        (item) => item.source
      ) ?? []
    ),
  ]

  return (
    <>
      <PageHeader
        title="Dependencies"
        subtitle={
          analysis
            ? `${analysis.summary.filesAnalyzed} files · ${analysis.summary.totalInternalDependencies} internal · ${analysis.summary.totalExternalDependencies} external`
            : undefined
        }
      />

      {loading ? (
        <p className="p-10 text-center text-sm text-slate-400">Analyzing dependencies…</p>
      ) : error ? (
        <p className="p-10 text-center text-sm text-red-400">{error}</p>
      ) : analysis ? (
        <>
          {analysis.warnings.length > 0 && (
            <p className="border-b border-slate-800 px-5 py-2 text-xs text-amber-400">
              {analysis.warnings.join(' ')}
            </p>
          )}

          <div className="min-h-0 flex-1">
            {nodes.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No source files found to visualize.
              </div>
            ) : (
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodesConnectable={false}
                fitView
                minZoom={0.2}
                maxZoom={1.5}
              >
                <Background />
                <Controls />
                <MiniMap pannable zoomable nodeColor="#1f6feb" style={{ width: 160, height: 100 }} />
              </ReactFlow>
            )}
          </div>

          <details className="max-h-56 shrink-0 overflow-auto border-t border-slate-800 px-5 py-2 text-xs">
            <summary className="cursor-pointer text-slate-400">
              {externalPackages.length} external packages ·{' '}
              {analysis.dependencyGraph.unresolvedImports.length} unresolved imports
            </summary>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {externalPackages.map((pkg) => (
                <span key={pkg} className="rounded border border-slate-800 px-2 py-0.5 font-mono text-slate-300">
                  {pkg}
                </span>
              ))}
            </div>

            {analysis.dependencyGraph.unresolvedImports.map((item, index) => (
              <p key={index} className="mt-1 text-slate-500">
                <span className="text-amber-400">{item.source}</span> — {item.from}:{item.line}, {item.reason}
              </p>
            ))}
          </details>
        </>
      ) : null}
    </>
  )
}
