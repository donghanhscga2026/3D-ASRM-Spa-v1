/**
 * Visible build version used to confirm all players in a match run the exact same client code.
 */
export const BUILD_VERSION = 'B5.1-2026.12.28';
export const BUILD_LABEL = `Bản dựng: ${BUILD_VERSION}`;

export function hasBuildMismatch(remoteVersion?: string | null): boolean {
  if (typeof remoteVersion !== 'string') return false;
  const clean = remoteVersion.trim();
  return clean.length > 0 && clean !== BUILD_VERSION;
}
