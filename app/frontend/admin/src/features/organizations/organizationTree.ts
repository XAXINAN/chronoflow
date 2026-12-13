import type { Organization } from '../../shared/models/api';

export type TreeNode = { org: Organization; depth: number };

/** Build the visible tree, promoting nodes whose parents are outside the returned scope. */
export function flattenOrganizations(orgs: Organization[]): TreeNode[] {
  const ids = new Set(orgs.map(org => org.id));
  const byParent = new Map<number | null, Organization[]>();
  for (const org of orgs) {
    const parent = org.parent_id != null && ids.has(org.parent_id) ? org.parent_id : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), org]);
  }
  const seen = new Set<number>();
  const visit = (org: Organization, depth: number, result: TreeNode[]) => {
    if (seen.has(org.id)) return;
    seen.add(org.id);
    result.push({ org, depth });
    for (const child of [...(byParent.get(org.id) ?? [])].sort(compare)) visit(child, depth + 1, result);
  };
  const compare = (a: Organization, b: Organization) => a.name.localeCompare(b.name, 'zh-CN');
  const result: TreeNode[] = [];
  for (const org of [...(byParent.get(null) ?? [])].sort(compare)) visit(org, 0, result);
  // A corrupt cyclic tree should still show each returned organization once.
  for (const org of [...orgs].sort(compare)) visit(org, 0, result);
  return result;
}
