
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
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

import { ArrowLeft, FileCode2 } from 'lucide-react'
import { api } from '../../lib/api'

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
  const navigate = useNavigate()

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
    <div className="space-y-6">
      <div>
        <button
          onClick={() => navigate(`/repositories/${repositoryId}`)}
          className="mb-4 flex items-center gap-2 text-sm text-slate-400 hover:text-white"
        >
          <ArrowLeft size={16} />
          Back to repository
        </button>

        <h2 className="text-2xl font-bold text-white">
          Dependency Graph
        </h2>

        <p className="mt-2 text-sm text-slate-400">
          {analysis?.repository.fullName ??
            'Understanding how files are connected'}
        </p>
      </div>

      {loading ? (
        <p className="py-16 text-center text-slate-400">
          Analyzing repository dependencies...
        </p>
      ) : error ? (
        <div className="rounded-xl border border-red-500/20 p-6 text-center">
          <p className="text-red-400">{error}</p>
        </div>
      ) : analysis ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              {
                label: 'Files analyzed',
                value: analysis.summary.filesAnalyzed,
              },
              {
                label: 'Imports',
                value: analysis.summary.totalImports,
              },
              {
                label: 'Internal dependencies',
                value: analysis.summary.totalInternalDependencies,
              },
              {
                label: 'External dependencies',
                value: analysis.summary.totalExternalDependencies,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-800 bg-slate-900/50 p-4"
              >
                <p className="text-xs text-slate-400">
                  {item.label}
                </p>

                <p className="mt-2 text-2xl font-bold text-white">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          {analysis.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
              <p className="mb-2 text-sm font-semibold text-amber-400">
                Analysis warnings
              </p>

              {analysis.warnings.map((warning, index) => (
                <p key={index} className="text-sm text-slate-400">
                  {warning}
                </p>
              ))}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <h3 className="text-sm font-semibold text-white">
                File dependency map
              </h3>

              <span className="text-xs text-slate-500">
                {nodes.length} nodes · {edges.length} connections
              </span>
            </div>

            <div className="h-[600px] w-full">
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
                 <MiniMap
  pannable
  zoomable
  bgColor="#0f172a"
  maskColor="rgba(148, 163, 184, 0.15)"
  nodeColor="#6366f1"
  style={{
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '12px',
    width: 160,
    height: 100,
  }}
/>
                </ReactFlow>
              )}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <h3 className="font-semibold text-white">
                External packages
              </h3>

              <div className="mt-3 flex flex-wrap gap-2">
                {externalPackages.length > 0 ? (
                  externalPackages.map((pkg) => (
                    <span
                      key={pkg}
                      className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300"
                    >
                      {pkg}
                    </span>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">
                    No external imports detected.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <h3 className="font-semibold text-white">
                Unresolved imports
              </h3>

              <div className="mt-3 space-y-2">
                {analysis.dependencyGraph.unresolvedImports.length > 0 ? (
                  analysis.dependencyGraph.unresolvedImports.map(
                    (item, index) => (
                      <div key={index} className="text-xs">
                        <p className="text-slate-300">
                          {item.source}
                        </p>
                        <p className="text-slate-500">
                          {item.from}: line {item.line}
                        </p>
                        <p className="text-amber-400">
                          {item.reason}
                        </p>
                      </div>
                    )
                  )
                ) : (
                  <p className="text-sm text-slate-500">
                    No unresolved imports.
                  </p>
                )}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}