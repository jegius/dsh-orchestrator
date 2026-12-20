/** DSH model catalog loading for the Team tab (mount load + manual refresh). */
import { useEffect, useReducer, type Dispatch } from 'react'
import type { ModelCatalogResponse } from '../core/protocol.ts'
import type { OrchestratorClient } from './api.ts'
import { describeError } from './model.ts'
import type { Translate } from './strings.ts'

interface CatalogState {
  catalog: ModelCatalogResponse | null
  loading: boolean
  error: string | null
}

type CatalogAction =
  | { type: 'start' }
  | { type: 'success'; catalog: ModelCatalogResponse; error: string | null }
  | { type: 'failure'; error: string }
  | { type: 'done' }

function catalogReducer(state: CatalogState, action: CatalogAction): CatalogState {
  switch (action.type) {
    case 'start': return { ...state, loading: true }
    case 'success': return { catalog: action.catalog, loading: state.loading, error: action.error }
    case 'failure': return { ...state, error: action.error }
    case 'done': return { ...state, loading: false }
  }
}

function loadCatalogInto(dispatch: Dispatch<CatalogAction>, client: OrchestratorClient, t: Translate, alive: () => boolean): Promise<void> {
  dispatch({ type: 'start' })
  return client.listModels()
    .then(value => {
      if (!alive()) return
      dispatch({ type: 'success', catalog: value, error: value.providers.length === 0 ? (value.detail ?? t('team.modelsEmpty')) : null })
    })
    .catch((err: unknown) => {
      if (alive()) dispatch({ type: 'failure', error: describeError(t, err) })
    })
    .finally(() => {
      if (alive()) dispatch({ type: 'done' })
    })
}

export interface TeamCatalogState {
  catalog: ModelCatalogResponse | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
}

export function useTeamCatalog(client: OrchestratorClient, t: Translate): TeamCatalogState {
  const [state, dispatch] = useReducer(catalogReducer, { catalog: null, loading: false, error: null })

  useEffect(() => {
    let alive = true
    void loadCatalogInto(dispatch, client, t, () => alive)
    return () => { alive = false }
    // Reload only when the client or the translator changes; refresh re-reads the catalog.
  }, [client, t])

  const reload = async (): Promise<void> => {
    await loadCatalogInto(dispatch, client, t, () => true)
  }

  return { catalog: state.catalog, loading: state.loading, error: state.error, reload }
}
