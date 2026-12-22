/** Design-stage scratch policy: temp data files in /tmp are allowed for inspection/validation; executable scratch is not. */

export const SCRATCH_DATA_EXTENSIONS: readonly string[] = ['.json', '.txt', '.md', '.csv', '.tsv', '.log', '.yaml', '.yml', '.xml', '.out']

/** True when the path looks like a non-executable data/doc file (extension allowlist). */
export function isScratchDataFile(file: string): boolean {
  const clean = file.trim().replace(/^['"]|['"]$/g, '').replace(/\\/g, '/').toLowerCase()
  return SCRATCH_DATA_EXTENSIONS.some(extension => clean.endsWith(extension))
}
