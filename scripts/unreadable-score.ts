/** What the kit's test and playground pages say when a chosen file does not load: alphaTab's reason and what to do. */
export function unreadableScore(fileName: string, error: unknown): string {
  const why = error instanceof Error ? error.message : String(error)
  return `${fileName} could not be read as a score. ${why}. Choose another copy or a different file.`
}
