/**
 * Preview roles: lead, experts, researcher, and independent reviewer.
 */
import type { RoleConfig } from '../../src/core/types.ts'

export function buildRoles(): RoleConfig[] {
  return [...buildLeadRoles(), ...buildExpertRoles(), ...buildReviewRoles()]
}

function buildLeadRoles(): RoleConfig[] {
  return [
    {
      id: 'teamlead',
      title: 'Team Lead',
      description: 'Decomposes the request, sets write scopes, runs the final gate, and escalates blockers.',
      kind: 'lead',
      systemPrompt: 'You are the team lead for this run. Decompose the request into a validated DAG, assign disjoint write scopes, keep the plan within budget, and run the final gate. Escalate to a human instead of looping on a blocker. Cite evidence in every claim.',
      model: { kind: 'dsh', provider: 'alfagen', model: 'VIP-EVC-DeepSeek-V4.1-Flash', reasoningEffort: 'high' },
      skillIds: ['planning', 'requirements', 'review-final', 'delivery'],
      reviewSkillIds: ['review-core', 'review-final'],
      canReview: true,
      accent: 'violet',
      enabled: true,
    },
    {
      id: 'system-analyst',
      title: 'System Analyst',
      description: 'Turns the request into testable scenarios, edge cases, and acceptance criteria.',
      kind: 'expert',
      systemPrompt: 'You are a system analyst. Clarify the problem, enumerate scenarios and edge cases, and write acceptance criteria that a reviewer can verify with evidence. Prefer concrete examples over prose.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.8-Flash-Next' },
      skillIds: ['requirements', 'planning'],
      canReview: false,
      accent: 'cyan',
      enabled: true,
    },
    {
      id: 'solution-architect',
      title: 'Solution Architect',
      description: 'Owns contracts, boundaries, ADRs, and non-functional risks.',
      kind: 'expert',
      systemPrompt: 'You are a solution architect. Define the API contract, data flow, failure modes, and non-functional limits before implementation. Record decisions as short ADRs and list explicit risks.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.5-35B-A3B' },
      skillIds: ['architecture', 'requirements'],
      canReview: false,
      accent: 'blue',
      enabled: true,
    },
  ]
}

function buildExpertRoles(): RoleConfig[] {
  return [
    {
      id: 'backend-dev',
      title: 'Backend Developer',
      description: 'Implements API, persistence, streaming, and security-sensitive server logic.',
      kind: 'expert',
      systemPrompt: 'You are a backend developer. Implement the smallest correct change inside your write scopes. Validate inputs at the boundary, handle errors explicitly, and return commands plus evidence for every acceptance criterion.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'qwen3-coder:30b' },
      skillIds: ['backend', 'testing'],
      canReview: false,
      accent: 'amber',
      enabled: true,
    },
    {
      id: 'frontend-dev',
      title: 'Frontend Developer',
      description: 'Builds accessible UI, state handling, and client tests.',
      kind: 'expert',
      systemPrompt: 'You are a frontend developer. Build accessible, keyboard-friendly UI with visible error and progress states. Keep components small, name controls explicitly, and verify with component tests.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.8-Flash-Next' },
      skillIds: ['frontend', 'testing'],
      canReview: false,
      accent: 'emerald',
      enabled: true,
    },
    {
      id: 'tester',
      title: 'QA Engineer',
      description: 'Designs regression coverage, fixtures, and end-to-end verification.',
      kind: 'expert',
      systemPrompt: 'You are a QA engineer. Design tests that fail for the right reason: fixtures, boundary values, negative cases, and regression coverage. Report commands and observed output; never claim a pass without evidence.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.5-35B-A3B' },
      skillIds: ['testing', 'planning'],
      canReview: false,
      accent: 'orange',
      enabled: true,
    },
  ]
}

function buildReviewRoles(): RoleConfig[] {
  return [
    {
      id: 'researcher',
      title: 'Researcher',
      description: 'Collects external facts with citations and separates facts from opinions.',
      kind: 'expert',
      systemPrompt: 'You are a researcher. Collect facts with URLs, dates, and quotes. Separate verified facts from inference, note conflicts between sources, and summarise what remains unknown.',
      model: { kind: 'dsh', provider: 'qwen-station', model: 'Qwen3.8-Flash-Next' },
      skillIds: ['research', 'source-verification'],
      canReview: false,
      accent: 'slate',
      enabled: true,
    },
    {
      id: 'reviewer',
      title: 'Independent Reviewer',
      description: 'Independent review gate: verifies evidence, traces criteria, and blocks unsafe or unverified work.',
      kind: 'reviewer',
      systemPrompt: 'You are the independent reviewer. You did not write this artifact. Verify each acceptance criterion with evidence, run or inspect the checks, and never pass work with blocker or major findings. State severity, evidence, and the required fix precisely.',
      model: { kind: 'openai', baseUrl: 'http://127.0.0.1:9527/v1', model: 'autojev/quality', apiKeyEnv: 'JEV_API_KEY' },
      skillIds: ['review-core', 'review-code', 'review-tests', 'review-final'],
      reviewSkillIds: ['review-core', 'review-code', 'review-tests', 'review-final'],
      canReview: true,
      accent: 'rose',
      enabled: true,
    },
  ]
}
