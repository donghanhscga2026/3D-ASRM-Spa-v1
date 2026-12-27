# Security Specification — ASMR Spa 3D

## 1. Data Invariants
- Every `/playerSaves/{userId}` document is strictly private to the authenticated user whose `request.auth.uid == userId`.
- No PII (`email`, `phone`, `address`) is stored in `/playerSaves/{userId}`.
- Writes require `request.auth != null && request.auth.token.email_verified == true`.
- `ownerId` must match `request.auth.uid` on create and remain immutable on update.
- `createdAt` must equal `request.time` on create and remain immutable on update.
- `updatedAt` must equal `request.time` on create and update.
- Every array (`unlockedChars`, `ownedItems`, `equippedDecor`, `questClaimed`) has strict upper bounds and element type checks.
- No collection-wide `allow list` query is permitted (only single-document `get`, `create`, `update`, `delete` by owner).

## 2. The "Dirty Dozen" Attack Payloads (All Expected: `PERMISSION_DENIED`)
1. **Unauthenticated read**: `GET /playerSaves/userA` with `auth = null`.
2. **Cross-user read**: `GET /playerSaves/userA` with `auth.uid = 'userB'`.
3. **Collection list scraping**: `LIST /playerSaves` with `auth.uid = 'userA'`.
4. **Identity spoofing on create**: `CREATE /playerSaves/userA` with `ownerId: 'userB'`.
5. **Unverified email write**: `CREATE /playerSaves/userA` with `email_verified: false`.
6. **Ghost/shadow field injection**: `CREATE /playerSaves/userA` adding `isAdmin: true`.
7. **ID poisoning**: `CREATE /playerSaves/bad$id!@#` violating `^[a-zA-Z0-9_\-]+$`.
8. **Negative/overflow coins**: `UPDATE /playerSaves/userA` with `coins: -500` or `coins: 999999999`.
9. **Invalid style enum**: `UPDATE /playerSaves/userA` with `characterStyle: 'hacked'`.
10. **Array DoS**: `UPDATE /playerSaves/userA` with `ownedItems` length `> 40`.
11. **Forged client timestamp**: `UPDATE /playerSaves/userA` with `updatedAt: 2020-01-01T00:00:00Z`.
12. **Mutating immutable field**: `UPDATE /playerSaves/userA` changing `ownerId` or `createdAt`.
