# orchestrator_health

Read-only health tool for agents: returns the orchestrator version and the number of runs, roles, skills and playbooks in the current state.

## Parameters

None.

## Example

```json
{"version":"0.1.0","runs":3,"roles":10,"skills":18,"playbooks":10}
```

## Security

Read-only: calls only `service.getState()`; no mutations, filesystem, network, process or environment access. Added through a human-gated tool PR.
