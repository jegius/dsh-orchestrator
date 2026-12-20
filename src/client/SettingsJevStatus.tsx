/** Jev connection-test outcome and current snapshot rows for the settings card. */
import type { ReactElement } from 'react'
import type { JevStatus } from '../core/types.ts'
import { Icon } from './icons.tsx'
import { formatClock } from './model.ts'
import type { Lang, Translate } from './strings.ts'

interface JevResultMetaProps {
  result: JevStatus
  lang: Lang
  t: Translate
}

function JevResultMeta({ result, lang, t }: JevResultMetaProps): ReactElement {
  return (
    <div className="orch-jev-result-meta">
      <span className="orch-pill orch-pill-xs" data-tone="neutral">{t('settings.jev.modeLabel')}: {result.mode}</span>
      {result.latencyMs !== undefined ? (
        <span className="orch-pill orch-pill-xs" data-tone="neutral">{t('settings.jev.testLatency', { n: result.latencyMs })}</span>
      ) : null}
      <span className="orch-pill orch-pill-xs" data-tone={result.configured ? 'info' : 'neutral'}>
        {t('settings.jev.configured')}: {result.configured ? t('settings.jev.configuredYes') : t('settings.jev.configuredNo')}
      </span>
      {result.checkedAt !== undefined ? (
        <span>{t('settings.jev.checkedAt', { time: formatClock(result.checkedAt, lang, true) })}</span>
      ) : null}
    </div>
  )
}

interface JevTestResultProps {
  result: JevStatus
  lang: Lang
  t: Translate
}

function JevTestResult({ result, lang, t }: JevTestResultProps): ReactElement {
  return (
    <div className="orch-jev-result" data-ok={result.reachable ? 'true' : 'false'} role="status" aria-live="polite">
      <div className="orch-jev-result-head">
        <Icon name={result.reachable ? 'check' : 'alert'} size={14} />
        <span className="orch-jev-result-title">
          {t('settings.jev.testResult')}: {result.reachable ? t('settings.jev.testOk') : t('settings.jev.testFail')}
        </span>
      </div>
      <JevResultMeta result={result} lang={lang} t={t} />
      {result.endpoint !== undefined && result.endpoint !== '' ? (
        <div className="orch-jev-result-meta"><code>{result.endpoint}</code></div>
      ) : null}
      {result.detail !== undefined && result.detail !== '' ? (
        <div className="orch-jev-result-detail">{result.detail}</div>
      ) : null}
    </div>
  )
}

export interface SettingsJevTestOutcomeProps {
  testError: string | null
  result: JevStatus | null
  lang: Lang
  t: Translate
}

export function SettingsJevTestOutcome({ testError, result, lang, t }: SettingsJevTestOutcomeProps): ReactElement {
  return (
    <>
      {testError !== null ? (
        <div className="orch-note" data-tone="danger" role="alert">
          <Icon name="alert" size={13} />
          <span>{testError}</span>
        </div>
      ) : null}
      {result !== null ? <JevTestResult result={result} lang={lang} t={t} /> : null}
    </>
  )
}

export interface SettingsJevCurrentProps {
  jev: JevStatus
  lang: Lang
  t: Translate
}

export function SettingsJevCurrent({ jev, lang, t }: SettingsJevCurrentProps): ReactElement {
  return (
    <div className="orch-jev-current">
      <Icon name="zap" size={11} />
      <span>{t('settings.jev.current')}:</span>
      <span className="orch-pill orch-pill-xs" data-tone={jev.reachable ? 'success' : 'warn'}>
        {jev.reachable ? t('jev.connected') : t('jev.fallback')}
      </span>
      <span>{t('settings.jev.modeLabel')}: {jev.mode}</span>
      {jev.checkedAt !== undefined ? (
        <span>· {t('settings.jev.checkedAt', { time: formatClock(jev.checkedAt, lang) })}</span>
      ) : null}
      {jev.endpoint !== undefined && jev.endpoint !== '' ? <code>{jev.endpoint}</code> : null}
    </div>
  )
}
