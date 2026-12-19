/** Pure availability logic for the chat's final-artifact button. */
export type ArtifactAvailability = 'ready' | 'generating' | 'unavailable'

/**
 * The chat can open the final artifact only after the run (or its revision run)
 * produced one. While the run is active the button is shown disabled with a
 * generating label instead of silently doing nothing on click.
 */
export function artifactAvailability(hasArtifact: boolean, running: boolean): ArtifactAvailability {
  if (hasArtifact) return 'ready'
  return running ? 'generating' : 'unavailable'
}
