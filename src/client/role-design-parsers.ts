/** Response parsers for the role design endpoints (browser transport). */
import type { RoleConfig } from '../core/types.ts'
import type { RoleCreateResponse, RoleDesignStartResponse } from '../core/role-design.ts'
import { asRecord, requireEntity, requireState } from './api-parsers.ts'
import { parseRunResponse } from './api-parsers.ts'

export function parseRoleCreateResponse(value: unknown): RoleCreateResponse {
  const record = asRecord(value, 'role create response')
  const state = requireState(record['state'], 'role create response.state')
  requireEntity(record['role'], 'role create response.role')
  return { role: record['role'] as RoleConfig, state }
}

export function parseRoleDesignStartResponse(value: unknown): RoleDesignStartResponse {
  const response = parseRunResponse(value)
  return { run: response.run, state: response.state }
}
