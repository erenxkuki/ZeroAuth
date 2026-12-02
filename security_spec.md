# ZeroAuth Firestore Security Specification

## 1. Data Invariants

1. **Identity & Role Integrity**: A user document `/users/{userId}` can only be created by the matching verified Firebase user (`request.auth.uid == userId`), and MUST initialize with `role == 'developer'`, `planSlug == 'free'`, and `status == 'active'`. Users cannot self-promote to `admin` or alter `planSlug` / `status`.
2. **PII Isolation**: `/users/{userId}` holds email addresses and account details; `get` is restricted to the owning user or admin, and `list` is restricted strictly to admins.
3. **Project Ownership & Master Gate**: Every project `/projects/{projectId}` has an immutable `ownerId == request.auth.uid`. All subcollections (`/keys/{keyId}`, `/hwids/{hwidId}`, `/logs/{logId}`) enforce the Master Gate (`get(/databases/$(database)/documents/projects/$(projectId)).data.ownerId == request.auth.uid`) on single-document operations and `resource.data.ownerId == request.auth.uid` on `list` queries.
4. **Immutable Audit Fields & Timestamps**: `ownerId`, `projectId`, and `createdAt` cannot be modified after creation. All `createdAt` and `updatedAt` timestamps must match `request.time`.
5. **Credential Hygiene**: `projects` only stores `apiKeyHash` (64-char SHA-256 hex) and `apiKeyPrefix`, never plaintext project secrets.
6. **Terminal & Append-Only Logs**: Request logs in `/projects/{projectId}/logs/{logId}` are append-only (`allow update: if false`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. **Self-Admin Promotion**: `create /users/uid_attacker` with `{ uid: "uid_attacker", role: "admin", planSlug: "business", ... }`.
2. **Plan Upgrade Spoofing**: `update /users/uid_1` changing `planSlug` from `"free"` to `"pro"`.
3. **Unverified Email Spoof**: `create /projects/proj_1` when `request.auth.token.email_verified == false`.
4. **Cross-Tenant Project Read**: `get /projects/proj_victim` by `uid_attacker`.
5. **Unfiltered Project List**: `list /projects` without `where("ownerId", "==", request.auth.uid)`.
6. **Shadow Field Injection**: `create /projects/proj_1` containing an extra `"isAdminBypass": true` field.
7. **Owner Reassignment**: `update /projects/proj_1` attempting to mutate `ownerId` to another UID.
8. **Backdated Timestamp Spoof**: `create /projects/proj_1/keys/key_1` with `createdAt` set to a client-supplied past timestamp (`!= request.time`).
9. **Orphaned Subcollection Key**: `create /projects/nonexistent_proj/keys/key_1` where parent project does not exist.
10. **ID Poisoning Attack**: `create /projects/../../etc/passwd` or a 1,500-char document ID.
11. **Value Poisoning on HWID Update**: `update /projects/proj_1/hwids/hwid_1` setting `deviceLabel` to a 500-char string or boolean.
12. **Log Tampering**: `update /projects/proj_1/logs/log_1` attempting to change `outcome` from `"hwid_mismatch"` to `"success"`.
13. **Subscription Self-Upgrade Spoofing**: `create` or `update /subscriptions/uid_attacker` setting `planSlug` to `"business"` or increasing `monthlyRequestLimit` without admin authorization.
