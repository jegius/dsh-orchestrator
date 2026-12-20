/**
 * Authenticated HTTP routes for the canvas client.
 *
 * DSH's ctx.connection.fetch registers exact paths with GET/HEAD/POST only.
 * Every mutation therefore travels in a POST body; ids are body fields.
 * The routes are mounted under ctx.connection (owner-only) and disappear with
 * the plugin fiber, so HMR/unload leaves no stale endpoints.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import {
  API_ROUTES,
  type ArtifactOpenRequest,
  type ArtifactReadRequest,
  type ArtifactRevisionRequest,
  type ChatRequest,
  type ChatSessionResponse,
  type DeleteChatSessionRequest,
  type CreateChatSessionRequest,
  type SelectChatSessionRequest,
  type CreateRunRequest,
  type ImportSkillRequest,
  type JevTestRequest,
  type RunActionRequest,
  type SettingsPatch,
  type SkillScoutRequest,
  type StartDemoRequest,
  type UpdateRoleRequest,
  type UpsertSkillRequest,
} from '../core/protocol.ts'
import type { OrchestratorService } from './service.ts'
import { badRequest } from './errors.ts'
import { asRecord, errorResponse, json, readJson } from './route-io.ts'
import { SKILL_REVIEW_ROUTES, type SkillReviewDecisionRequest, type SkillReviewStartRequest } from '../core/skill-review.ts'
import { decideSkillReview, startSkillReview } from './skill-review.ts'
import { ROLE_DESIGN_ROUTES, type RoleCreateRequest, type RoleDesignStartRequest } from '../core/role-design.ts'
import { createCustomRole, startRoleDesign } from './role-design.ts'
import { TOOL_PR_ROUTES } from '../core/tool-pr.ts'
import { openToolPrForRun } from './tool-pr.ts'
export interface RouteRegistration {
  path: string
  methods: ('GET' | 'HEAD' | 'POST')[]
  requestBody: 'buffered' | 'streaming'
  fetch: (request: Request) => Promise<Response>
}
export function createRoutes(service: OrchestratorService): RouteRegistration[] {
  const handle = (fn: (request: Request) => Promise<Response>) => async (request: Request): Promise<Response> => {
    try {
      return await fn(request)
    } catch (error) {
      return errorResponse(error)
    }
  }
  return [
    {
      path: API_ROUTES.health,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: handle(async () => json(await service.health())),
    },
    {
      path: API_ROUTES.state,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: handle(async () => json(service.getState())),
    },
    {
      path: API_ROUTES.models,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: handle(async () => json(await service.listModels())),
    },
    {
      path: API_ROUTES.runs,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as CreateRunRequest
        return json(await service.createRun(body), 201)
      }),
    },
    {
      path: API_ROUTES.demo,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as StartDemoRequest
        return json(await service.startDemo(body), 201)
      }),
    },
    {
      path: API_ROUTES.actions,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request))
        const runId = typeof body['runId'] === 'string' ? body['runId'] : ''
        const action = typeof body['action'] === 'string' ? body['action'] : ''
        if (!runId) throw badRequest('runId is required.')
        if (!action) throw badRequest('action is required.')
        const payload: RunActionRequest = {
          runId,
          action: action as RunActionRequest['action'],
          ...(typeof body['taskId'] === 'string' ? { taskId: body['taskId'] } : {}),
          ...(typeof body['reason'] === 'string' ? { reason: body['reason'] } : {}),
        }
        return json(await service.runAction(runId, payload))
      }),
    },
    {
      path: API_ROUTES.roles,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as UpdateRoleRequest
        if (typeof body.roleId !== 'string' || body.roleId.length === 0) throw badRequest('roleId is required.')
        const { roleId, ...patch } = body
        return json(await service.updateRole(roleId, patch))
      }),
    },
    {
      path: API_ROUTES.skills,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as UpsertSkillRequest
        return json(await service.upsertSkill(body), 201)
      }),
    },
    {
      path: API_ROUTES.skillsImport,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as ImportSkillRequest
        return json(await service.importSkill(body), 201)
      }),
    },
    {
      path: API_ROUTES.skillsScout,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as SkillScoutRequest
        return json(await service.scoutSkills(body))
      }),
    },
    {
      path: TOOL_PR_ROUTES.open,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request))
        const runId = typeof body['runId'] === 'string' ? body['runId'].trim() : ''
        if (runId === '') throw badRequest('runId is required.')
        return json(await openToolPrForRun(service, runId))
      }),
    },
    {
      path: ROLE_DESIGN_ROUTES.createRole,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as RoleCreateRequest
        return json(await createCustomRole(service, body), 201)
      }),
    },
    {
      path: ROLE_DESIGN_ROUTES.designRole,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as RoleDesignStartRequest
        return json(await startRoleDesign(service, body), 201)
      }),
    },
    {
      path: SKILL_REVIEW_ROUTES.start,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as SkillReviewStartRequest
        return json(await startSkillReview(service, body), 201)
      }),
    },
    {
      path: SKILL_REVIEW_ROUTES.decision,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as SkillReviewDecisionRequest
        return json(await decideSkillReview(service, body))
      }),
    },
    {
      path: API_ROUTES.chat,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as ChatRequest
        return json(await service.sendChatMessage(body), 201)
      }),
    },
    {
      path: API_ROUTES.chatSessions,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as CreateChatSessionRequest
        const created: ChatSessionResponse = await service.createChatSession(body)
        return json(created, 201)
      }),
    },
    {
      path: API_ROUTES.chatSessionSelect,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as SelectChatSessionRequest
        return json(await service.selectChatSession(body))
      }),
    },
    {
      path: API_ROUTES.chatSessionDelete,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as DeleteChatSessionRequest
        return json(await service.deleteChatSession(body))
      }),
    },
    {
      path: API_ROUTES.artifactRead,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as ArtifactReadRequest
        return json(await service.readArtifact(body))
      }),
    },
    {
      path: API_ROUTES.artifactOpen,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as ArtifactOpenRequest
        return json(await service.openArtifact(body))
      }),
    },
    {
      path: API_ROUTES.artifactRevisions,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as ArtifactRevisionRequest
        return json(await service.requestArtifactRevision(body), 201)
      }),
    },
    {
      path: API_ROUTES.settings,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as SettingsPatch
        return json(await service.updateSettings(body))
      }),
    },
    {
      path: API_ROUTES.jevTest,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handle(async (request) => {
        const body = asRecord(await readJson<unknown>(request)) as unknown as JevTestRequest
        return json(await service.testJev(body))
      }),
    },
  ]
}

/** Mount all routes under the authenticated connection carrier; unload removes them. */
export function mountRoutes(ctx: Context, service: OrchestratorService): void {
  ctx.inject(['connection'], (scope) => {
    for (const route of createRoutes(service)) {
      scope.effect(
        () => scope.connection.fetch.register(route),
        `orchestrator: ${route.path}`,
      )
    }
  })
}