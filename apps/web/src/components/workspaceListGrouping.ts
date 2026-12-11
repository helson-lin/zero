export type WorkspaceListGrouping = "repository" | "host" | "none";

export function groupWorkspaceRows<Row>(
  rows: readonly Row[],
  groupFor: (row: Row) => { key: string; label: string },
) {
  const groups = new Map<string, { key: string; label: string; entries: Row[] }>();
  for (const row of rows) {
    const { key, label } = groupFor(row);
    const group = groups.get(key);
    if (group) group.entries.push(row);
    else groups.set(key, { key, label, entries: [row] });
  }
  return [...groups.values()];
}
