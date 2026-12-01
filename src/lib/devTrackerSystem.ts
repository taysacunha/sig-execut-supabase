/** Keep stored identifiers distinct from translated display labels. */
export function normalizeDevTrackerSystem(value: string): string {
  return value.trim().toLowerCase();
}