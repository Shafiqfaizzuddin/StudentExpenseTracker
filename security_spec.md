# Security Specification — Student Expense Tracker

## 1. Data Invariants
1. **Strict Owner Isolation**: Expenses under `users/{userId}/expenses/{expenseId}` can only be read, created, updated, or deleted when `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`.
2. **Identity Binding**: Every expense document must store `uid == request.auth.uid` matching the path `{userId}`, and `uid` is immutable after creation.
3. **Monetary Integrity**: `totalPaidSen` and `personalAmountSen` must be positive integers (`> 0`, `<= 100000000`), and `personalAmountSen <= totalPaidSen`. An unsplit record stores the full total as the personal amount. A split record stores an integer `splitCount >= 2`; the student's confirmed share can differ from an equal split.
4. **Calendar Date Integrity**: `transactionDate` must be a valid `YYYY-MM-DD` string matching `^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$`.
5. **Descriptive Completeness**: At least one of `merchant` or `description` must be non-empty, within bounded lengths (`<= 120` and `<= 240`).
6. **Allowlisted Enums & Keys**: `category` and `paymentMethod` must belong to fixed enums; no shadow/ghost fields are allowed (`hasOnly`); `lineItems` is bounded to `<= 50` entries.
7. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation; `createdAt` is immutable on update and `updatedAt` must equal `request.time`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write** (`request.auth == null`).
2. **Unverified email** (`request.auth.token.email_verified == false`).
3. **Cross-user read/list** (User A reading `users/userB/expenses`).
4. **Cross-user write** (User A creating under `users/userB/expenses/exp1` with `uid: "userA"` or `"userB"`).
5. **UID spoofing inside own path** (User A creating under `users/userA/expenses/exp1` with `uid: "userB"`).
6. **Shadow/ghost field on create** (adding `isAdmin: true` or `extraField: 1`).
7. **Shadow/ghost field or immutable field mutation on update** (mutating `uid` or `createdAt`).
8. **Zero or negative totalPaidSen** (`totalPaidSen: 0` or `-500`).
9. **Personal share exceeding total paid** (`totalPaidSen: 850, personalAmountSen: 1000`).
10. **Float instead of integer sen** (`totalPaidSen: 8.5`).
11. **Invalid category or paymentMethod** (`category: "Gambling"`, `paymentMethod: "Crypto"`).
12. **Oversized ID or missing merchant+description** (`expenseId` > 128 chars or containing `/`, or both `merchant: ""` and `description: ""`).
