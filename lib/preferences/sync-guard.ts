/**
 * Guards against preference load/persist races between server and local edits.
 */
export function shouldApplyRemotePreferences(
  localVersion: number,
  versionAtLoadStart: number
): boolean {
  return localVersion === versionAtLoadStart;
}

export function shouldCommitPersistedPreferences(
  persistVersion: number,
  currentVersion: number
): boolean {
  return persistVersion === currentVersion;
}
