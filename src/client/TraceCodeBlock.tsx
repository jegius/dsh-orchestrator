/** IDEA-style highlighted code block with language badge and copy action. */
import type { ReactElement } from 'react'
import type { AgentTraceCopy } from './agent-trace-strings.ts'
import { detectLanguage, highlightCode, keyedTokens, normaliseLanguage, type TraceLanguage } from './trace-highlight.ts'
import { TraceCopyButton } from './TraceCopyButton.tsx'

const LANGUAGE_LABEL: Record<TraceLanguage, string> = {
  ts: 'TypeScript', js: 'JavaScript', json: 'JSON', bash: 'Shell', python: 'Python', html: 'HTML', css: 'CSS', md: 'Markdown', text: 'Text',
  go: 'Go', java: 'Java', c: 'C', cpp: 'C++', csharp: 'C#', rust: 'Rust', ruby: 'Ruby', php: 'PHP', sql: 'SQL', yaml: 'YAML', toml: 'TOML', xml: 'XML', kotlin: 'Kotlin', swift: 'Swift', scala: 'Scala', dockerfile: 'Dockerfile', makefile: 'Makefile',
}

export interface TraceCodeBlockProps {
  text: string
  language?: string | undefined
  hint?: string | undefined
  copy: AgentTraceCopy
  /** Optional label shown instead of the detected language. */
  badge?: string | undefined
}

export function TraceCodeBlock({ text, language, hint, copy, badge }: TraceCodeBlockProps): ReactElement {
  const resolved = normaliseLanguage(language) ?? detectLanguage(text, hint)
  const tokens = highlightCode(text, resolved)
  const rendered = keyedTokens(tokens).map(token => <span key={token.key} className={'orch-tok-' + token.kind}>{token.text}</span>)
  return (
    <div className="orch-code-block" data-lang={resolved}>
      <div className="orch-code-head">
        <span className="orch-code-lang">{badge ?? LANGUAGE_LABEL[resolved]}</span>
        <TraceCopyButton text={text} copy={copy} />
      </div>
      <pre className="orch-trace-code orch-code-idea" data-lang={resolved}>
        <code>{rendered}</code>
      </pre>
    </div>
  )
}
