# Strata Security Specification (Firestore Catalog)

## 1. Data Invariants
1. User design projects (`Doc` files) MUST NOT be stored in Firestore; all user project state stays strictly in local IndexedDB/browser storage.
2. Public catalog reads (`catalog_elements`, `catalog_templates`) may only return documents where `published == true` unless the authenticated caller is a verified administrator.
3. All writes to `catalog_elements` and `catalog_templates` require a verified email (`email_verified == true`), admin status (`ahmadaliblockburewala38@gmail.com` or `/admins/{uid}`), strict allowlisted keys (`hasAll` + `hasOnly`), bounded string/list lengths, server timestamps (`request.time`), and matching `ownerId == request.auth.uid`.
4. `/admins/{adminId}` documents are strictly immutable from client SDKs (no client creation, self-promotion, or listing).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/catalog_elements/el-1`.
2. Non-admin signed-in user write to `/catalog_elements/el-2`.
3. Unverified email admin write (`email_verified: false`) to `/catalog_elements/el-3`.
4. Spoofed `ownerId` (`ownerId: "other-uid"`) on `/catalog_elements/el-4` create.
5. Ghost field injection (`{ ..., verified: true }`) on `/catalog_elements/el-5` create or update.
6. Oversized SVG payload (`svg.length > 15000`) in `/catalog_elements/el-6`.
7. Oversized `tags` array (`tags.length > 10`) in `/catalog_elements/el-7`.
8. Invalid path ID (`../etc/passwd` or > 128 chars) on `/catalog_elements/{elementId}`.
9. Client-forged `createdAt` or `updatedAt` timestamp (not equal to `request.time`).
10. Update mutating immutable fields (`ownerId` or `createdAt`) on `/catalog_templates/tpl-1`.
11. Unfiltered `list` query on `/catalog_elements` without `published == true` as a public user.
12. Self-promotion write to `/admins/{callerUid}` attempting to grant admin role.
