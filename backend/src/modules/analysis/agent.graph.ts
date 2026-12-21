// The coding agent as a LangGraph state machine:
//
//   retrieve → decide ⇄ use_tool
//                 ↓
//               edit ──→ test ──→ end
//                 ↑_________|   (failed edit or failing test, up to 3 tries)
//
// Everything with side effects is passed in, so the control flow is testable.
import { Annotation, END, START, StateGraph } from '@langchain/langgraph'
import { z } from 'zod'

import { env } from '../../config/env.js'

import { applyEdits, type PatchFile, type SourceFile } from './patch.service.js'
import type { TestResult } from './sandbox.service.js'

const MAX_TOOL_CALLS = 2
const MAX_ATTEMPTS = 3
// Keeps the prompt within num_ctx in ollama-cpu/Modelfile.
const MAX_FILES_SIZE = Math.min(24_000, env.LLM_CONTEXT_CHARS)

export const decisionSchema = z.object({
  action: z.enum(['search_code', 'read_file', 'edit']),
  argument: z.string(),
})

export const editsSchema = z.object({
  explanation: z.string(),
  edits: z.array(
    z.object({ path: z.string(), search: z.string(), replace: z.string(), reason: z.string() })
  ),
})

export interface AgentTools {
  retrieve: (query: string) => Promise<SourceFile[]>
  searchCode: (query: string) => Promise<SourceFile[]>
  readFile: (path: string) => Promise<SourceFile | null>
  decide: (prompt: string) => Promise<z.infer<typeof decisionSchema>>
  propose: (prompt: string) => Promise<z.infer<typeof editsSchema>>
  test: (files: PatchFile[]) => Promise<TestResult>
  // Records progress so the user can watch the agent work.
  step: (name: string, detail: string) => Promise<void>
}

const latest = <T>(initial: T) =>
  Annotation<T>({ reducer: (_old, next) => next, default: () => initial })

const State = Annotation.Root({
  request: latest(''),
  paths: latest<string[]>([]),
  files: latest<SourceFile[]>([]),
  decision: latest<z.infer<typeof decisionSchema> | null>(null),
  toolCalls: latest(0),
  attempts: latest(0),
  feedback: latest(''),
  explanation: latest(''),
  patch: latest<PatchFile[]>([]),
  test: latest<TestResult | null>(null),
  done: latest(false),
})

type AgentState = typeof State.State

// Whole files only: search/replace needs their exact text.
function addFiles(current: SourceFile[], found: SourceFile[]) {
  const files = [...current]
  let size = files.reduce((total, file) => total + file.content.length, 0)

  for (const file of found) {
    if (!files.some((item) => item.path === file.path) && size + file.content.length <= MAX_FILES_SIZE) {
      files.push(file)
      size += file.content.length
    }
  }

  return files
}

const listFiles = (files: SourceFile[]) =>
  files.map((file) => `<file path="${file.path}">\n${file.content}\n</file>`).join('\n\n')

export function buildAgent(tools: AgentTools) {
  return new StateGraph(State)
    .addNode('retrieve', async (state: AgentState) => {
      const files = addFiles([], await tools.retrieve(state.request))
      await tools.step('Searched the code', files.map((file) => file.path).join(', ') || 'Nothing found')
      return { files }
    })
    .addNode('decide', async (state: AgentState) => {
      const decision = await tools.decide(
        [
          `Task:\n${state.request}`,
          `All files in the repository:\n${state.paths.join('\n')}`,
          `Files you have already read:\n${listFiles(state.files)}`,
          'Choose the next action: "read_file" (argument: one path you have not read), ' +
            '"search_code" (argument: search words), or "edit" if you have enough to make the change.',
        ].join('\n\n')
      )
      return { decision }
    })
    .addNode('use_tool', async (state: AgentState) => {
      const { action, argument } = state.decision!
      const found =
        action === 'read_file'
          ? [await tools.readFile(argument)].filter((file) => file !== null)
          : await tools.searchCode(argument)
      const files = addFiles(state.files, found)

      await tools.step(
        action === 'read_file' ? 'Read a file' : 'Searched again',
        files.length > state.files.length ? argument : `${argument} (nothing new)`
      )

      // A lookup that found nothing new would only be repeated, so move on.
      const toolCalls = files.length > state.files.length ? state.toolCalls + 1 : MAX_TOOL_CALLS

      return { files, toolCalls }
    })
    .addNode('edit', async (state: AgentState) => {
      const attempts = state.attempts + 1
      await tools.step('Writing code', `Attempt ${attempts} of ${MAX_ATTEMPTS}`)

      const result = await tools.propose(
        [
          `Task:\n${state.request}`,
          state.feedback && `Your previous attempt failed. Fix it.\n${state.feedback}`,
          listFiles(state.files),
        ]
          .filter(Boolean)
          .join('\n\n')
      )

      if (result.edits.length === 0) {
        return { attempts, explanation: result.explanation, patch: [], done: true }
      }

      try {
        const patch = applyEdits(state.files, result.edits)
        return { attempts, explanation: result.explanation, patch, feedback: '', test: null }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid edit'
        await tools.step('Edit did not apply', message)
        return { attempts, patch: [], feedback: message }
      }
    })
    .addNode('run_tests', async (state: AgentState) => {
      await tools.step('Running tests', 'In a Docker sandbox')
      let test: TestResult

      try {
        test = await tools.test(state.patch)
      } catch (error) {
        // Docker or GitHub being unavailable says nothing about the code:
        // keep the change so it can be tested later.
        const log = error instanceof Error ? error.message : 'Unknown error'
        await tools.step('Could not run tests', log)
        return { test: { passed: false, command: 'setup', log }, done: true }
      }

      await tools.step(test.passed ? 'Tests passed' : 'Tests failed', test.command)

      return {
        test,
        done: test.passed,
        feedback: test.passed
          ? ''
          : `These edits were applied:\n${state.patch.map((file) => file.diff).join('\n')}\n` +
            `but the tests failed:\n${test.log.slice(-4000)}\n` +
            'Send the complete corrected edits against the original files shown below.',
      }
    })
    .addEdge(START, 'retrieve')
    .addEdge('retrieve', 'decide')
    .addConditionalEdges(
      'decide',
      (state: AgentState) =>
        state.decision!.action === 'edit' || state.toolCalls >= MAX_TOOL_CALLS ? 'edit' : 'use_tool',
      ['edit', 'use_tool']
    )
    .addConditionalEdges(
      'use_tool',
      (state: AgentState) => (state.toolCalls >= MAX_TOOL_CALLS ? 'edit' : 'decide'),
      ['edit', 'decide']
    )
    .addConditionalEdges(
      'edit',
      (state: AgentState) => {
        if (state.done) return END
        if (state.patch.length > 0) return 'run_tests'
        return state.attempts < MAX_ATTEMPTS ? 'edit' : END
      },
      ['edit', 'run_tests', END]
    )
    .addConditionalEdges(
      'run_tests',
      (state: AgentState) => (state.done || state.attempts >= MAX_ATTEMPTS ? END : 'edit'),
      ['edit', END]
    )
    .compile()
}
