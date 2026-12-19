import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { OrchestratorService } from '../service.ts'

export default function registerHealthTool(ctx: Context, service: OrchestratorService): void {
  ctx.tools.register(defineTool({
    name: 'orchestrator_health',
    description: 'Return orchestrator health counters: version, runs, roles, skills and playbooks.',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          version: { type: 'string', required: true },
          runs: { type: 'integer', required: true },
          roles: { type: 'integer', required: true },
          skills: { type: 'integer', required: true },
          playbooks: { type: 'integer', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: 'Orchestrator ' + value.version + ': ' + String(value.runs) + ' runs, ' + String(value.roles) + ' roles, ' + String(value.skills) + ' skills, ' + String(value.playbooks) + ' playbooks.',
      }],
    },
    execute() {
      const state = service.getState()
      return Promise.resolve({ version: state.version, runs: state.runs.length, roles: state.roles.length, skills: state.skills.length, playbooks: state.playbooks.length })
    },
  }))
}
