import assert from 'node:assert/strict';
import { flattenOrganizations } from '../src/features/organizations/organizationTree.ts';

const org = (id, parent_id, name) => ({ id, parent_id, name, disabled: false, member_count: 0, manager_count: 0 });
assert.deepEqual(flattenOrganizations([org(2, 1, 'B'), org(1, null, 'A')]).map(x => [x.org.id,x.depth]), [[1,0],[2,1]]);
assert.deepEqual(flattenOrganizations([org(2, 1, 'B'), org(3, 2, 'C')]).map(x => [x.org.id,x.depth]), [[2,0],[3,1]]);
assert.equal(flattenOrganizations([org(1, 2, 'A'), org(2, 1, 'B')]).length, 2);
console.log('organization tree tests passed');
