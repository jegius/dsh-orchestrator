/** Language selection for artifact files: extension/filename hint first, then content detection. */
import { sourcePathOf } from './artifact-kinds.ts'
import { detectLanguage, languageFromPath, type TraceLanguage } from './trace-highlight.ts'

export { isHighlightedArtifactFile } from './artifact-kinds.ts'

const NAME_LANGUAGES: Record<string, TraceLanguage> = {
  dockerfile: 'dockerfile', makefile: 'makefile', gnumakefile: 'makefile', gemfile: 'ruby', 'go.mod': 'go', 'go.sum': 'go',
}

function specialLanguageFor(name: string): TraceLanguage | undefined {
  if (name in NAME_LANGUAGES) return NAME_LANGUAGES[name]
  if (name.startsWith('dockerfile.')) return 'dockerfile'
  if (name.endsWith('.gradle')) return 'java'
  if (name.endsWith('.toml')) return 'toml'
  if (name.endsWith('.xml')) return 'xml'
  return undefined
}

/** Explicit language for a bundle path (code, config/manifest, YAML/TOML/XML, Dockerfile/Makefile). */
export function artifactLanguageFor(file: string): TraceLanguage | undefined {
  const fromPath = languageFromPath(file)
  if (fromPath !== undefined) return fromPath
  return specialLanguageFor((sourcePathOf(file).split('/').at(-1) ?? '').toLowerCase())
}

/** Resolve language for a file, falling back to content heuristics when the path is unknown. */
export function resolveArtifactLanguage(file: string, content: string): TraceLanguage {
  return artifactLanguageFor(file) ?? detectLanguage(content)
}
