/** Skill Scout result: report note, candidate list with status/risk/Open, quarantine hint. */
import type { ReactElement } from 'react'
import type { SkillScoutCandidate, SkillScoutResponse } from '../core/protocol.ts'
import { Icon } from './icons.tsx'
import type { Translate } from './strings.ts'

type CandidateTone = 'success' | 'danger' | 'neutral'
type CandidateStatusKey = 'skills.scoutStatusImported' | 'skills.scoutStatusRejected' | 'skills.scoutStatusError' | 'skills.scoutStatusSkipped'

function candidateTone(candidate: SkillScoutCandidate): CandidateTone {
  if (candidate.status === 'imported') return 'success'
  if (candidate.status === 'rejected' || candidate.status === 'error') return 'danger'
  return 'neutral'
}

function candidateStatusKey(candidate: SkillScoutCandidate): CandidateStatusKey {
  if (candidate.status === 'imported') return 'skills.scoutStatusImported'
  if (candidate.status === 'rejected') return 'skills.scoutStatusRejected'
  if (candidate.status === 'error') return 'skills.scoutStatusError'
  return 'skills.scoutStatusSkipped'
}

interface ScoutCandidateProps {
  candidate: SkillScoutCandidate
  t: Translate
  onOpenSkill: (skillId: string) => void
}

function ScoutCandidate({ candidate, t, onOpenSkill }: ScoutCandidateProps): ReactElement {
  const skillId = candidate.skillId
  return (
    <div className="orch-scout-item" data-status={candidate.status}>
      <div className="orch-scout-item-top">
        <span className="orch-scout-item-name">{candidate.name}</span>
        <span className="orch-pill orch-pill-xs" data-tone={candidateTone(candidate)}>{t(candidateStatusKey(candidate))}</span>
        <span className="orch-scout-score">{Math.round(candidate.score * 100)}%</span>
      </div>
      {candidate.description !== '' ? <div className="orch-scout-item-desc">{candidate.description}</div> : null}
      <div className="orch-scout-item-why">{candidate.why}</div>
      <div className="orch-scout-item-foot">
        <a className="orch-scout-link" href={candidate.url} target="_blank" rel="noreferrer noopener">{candidate.repo}</a>
        {candidate.stars > 0 ? <span className="orch-scout-stars">★ {candidate.stars}</span> : null}
        {candidate.tags.slice(0, 4).map(tag => <span className="orch-tag" key={tag}>{tag}</span>)}
        {candidate.risk !== undefined && candidate.risk.length > 0 ? <span className="orch-scout-risk">{candidate.risk.join(', ')}</span> : null}
        {candidate.error !== undefined ? <span className="orch-hint">{candidate.error}</span> : null}
        {candidate.status === 'imported' && skillId !== undefined ? (
          <button type="button" className="orch-btn orch-btn-secondary orch-btn-sm" onClick={() => { onOpenSkill(skillId) }}>
            <Icon name="edit" size={11} />{t('skills.scoutOpen')}
          </button>
        ) : null}
      </div>
    </div>
  )
}

export interface SkillsScoutResultProps {
  t: Translate
  result: SkillScoutResponse
  onOpenSkill: (skillId: string) => void
}

export function SkillsScoutResult({ t, result, onOpenSkill }: SkillsScoutResultProps): ReactElement {
  return (
    <div className="orch-scout-result" role="status">
      <div className="orch-note" data-tone={result.imported > 0 ? 'info' : 'warn'}>
        <Icon name={result.analysis === 'llm' ? 'sparkles' : 'search'} size={14} />
        <span>{result.report}</span>
      </div>
      {result.candidates.length > 0 ? (
        <div className="orch-scout-list">
          {result.candidates.map(candidate => (
            <ScoutCandidate key={candidate.url} candidate={candidate} t={t} onOpenSkill={onOpenSkill} />
          ))}
        </div>
      ) : (
        <div className="orch-hint">{t('skills.scoutNoCandidates')}</div>
      )}
      {result.imported > 0 ? <div className="orch-hint">{t('skills.scoutQuarantineNote')}</div> : null}
    </div>
  )
}
