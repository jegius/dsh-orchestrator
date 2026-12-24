/** Bundle path helpers shared by the artifact bundle writer and lead-chat deliverable links. */
export function safeArtifactKey(key: string): string {
  const cleaned = key.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return cleaned === '' ? 'task' : cleaned.slice(0, 60)
}

/** Task artifact markdown path inside the run artifact bundle (tasks/01-plan.md, ...). */
export function taskArtifactFilePath(index: number, key: string): string {
  return 'tasks/' + String(index + 1).padStart(2, '0') + '-' + safeArtifactKey(key) + '.md'
}
