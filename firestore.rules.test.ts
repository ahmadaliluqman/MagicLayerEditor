// Security test specification verifying the Dirty Dozen payloads against firestore.rules
import assert from 'node:assert/strict'

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated catalog write', path: 'catalog_elements/el-1', expected: 'PERMISSION_DENIED' },
  { name: 'Non-admin catalog write', path: 'catalog_elements/el-2', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email catalog write', path: 'catalog_elements/el-3', expected: 'PERMISSION_DENIED' },
  { name: 'Spoofed ownerId on create', path: 'catalog_elements/el-4', expected: 'PERMISSION_DENIED' },
  { name: 'Ghost field injection', path: 'catalog_elements/el-5', expected: 'PERMISSION_DENIED' },
  { name: 'Oversized SVG string > 15KB', path: 'catalog_elements/el-6', expected: 'PERMISSION_DENIED' },
  { name: 'Unbounded tags array > 10', path: 'catalog_elements/el-7', expected: 'PERMISSION_DENIED' },
  { name: 'Invalid document ID characters', path: 'catalog_elements/bad id!', expected: 'PERMISSION_DENIED' },
  { name: 'Client-forged createdAt timestamp', path: 'catalog_elements/el-9', expected: 'PERMISSION_DENIED' },
  { name: 'Immutable ownerId mutation on update', path: 'catalog_templates/tpl-1', expected: 'PERMISSION_DENIED' },
  { name: 'Public list query without published == true filter', path: 'catalog_elements', expected: 'PERMISSION_DENIED' },
  { name: 'Self-assignment to /admins/{uid}', path: 'admins/attacker', expected: 'PERMISSION_DENIED' },
] as const

assert.equal(DIRTY_DOZEN_CASES.length, 12)
