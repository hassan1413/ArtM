# ART MOMENT – Security Specification & Threat Model

## 1. Core Data Invariants
1. **Strict Closed Registration & Role Integrity**: No user may self-assign `admin`, `employee`, or `freelancer` roles. Only an authenticated Admin (the email-verified bootstrapped Admin `h.alsalem1413@gmail.com` or an active `admin` record in `/users/{uid}`) may create admin/staff accounts, invitations, or assign roles.
2. **PII Isolation**: `/customers` and `/weddingOrders` (containing client phones, package prices, and payment balances) are readable and writable strictly by Admins. `/users/{userId}` is readable only by Admins or the owning user (`request.auth.uid == userId`).
3. **Scoped Task & Earnings Isolation**: Employees and Freelancers may only list/get `/tasks` and `/payments` where `assigneeId == request.auth.uid` or `recipientId == request.auth.uid`.
4. **Tiered Task Updates & Terminal Approval Lock**: Staff assignees may only update operational workflow fields (`status`, `assigneeNotes`, `actualDeliveryDate`, `actualDeliveryTime`, `receivedAtServer`, `startedAtServer`, `deliveredAtServer`, `updatedAt`) and are mathematically blocked from setting `status == 'approved'`, modifying `agreedAmount`/`paidAmount`/`remainingAmount`/`paymentStatus`, or altering any task once `status == 'approved'`.
5. **Immutable Financial Ledger & Audit Trail**: Approved `/payments`, `/deliveries`, and `/activityLogs` cannot be updated or deleted (`allow update, delete: if false`). Errors in disbursements require a documented reversal entry.
6. **Temporal Integrity**: All server-recorded timestamps (`createdAt`, `updatedAt`) must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Anonymous attempt to read `/weddingOrders/order_1`.
2. **Self-Admin Privilege Escalation**: Non-admin user creating `/users/{uid}` with `role: "admin"` without verified admin bootstrap or invite.
3. **Email Spoofing Attack**: Unverified token (`email_verified: false`, `email: "h.alsalem1413@gmail.com"`) attempting Admin write.
4. **Cross-Staff Task Snooping**: Employee A attempting `get` or `list` on `/tasks` belonging to Employee B.
5. **Cross-Staff Compensation Snooping**: Freelancer A attempting `get` or `list` on `/payments` where `recipientId == "freelancer_b"`.
6. **Self-Approval State Shortcutting**: Employee A updating their own task in `/tasks/{taskId}` to `status: "approved"`.
7. **Compensation Tampering**: Employee A updating `agreedAmount: 99999` or `paidAmount: 0` on their assigned task.
8. **Post-Approval Mutation**: Employee A attempting to modify `assigneeNotes` or `status` on a task whose existing `status == "approved"`.
9. **Shadow / Ghost Field Injection**: User or Admin sending an unlisted ghost field (e.g., `isSuperAdmin: true`) inside a `/tasks` or `/users` update.
10. **Path Variable Poisoning (ID Overflow)**: Attempting to create a document at `/weddingOrders/<200-char-invalid-id!@#>`.
11. **Financial Ledger Tampering / Deletion**: Attempting `updateDoc` or `deleteDoc` on an existing `/payments/{paymentId}` record.
12. **Client Timestamp Forgery**: Attempting to create a `/payments` or `/activityLogs` document with a forged past/future `createdAt` instead of `request.time`.
