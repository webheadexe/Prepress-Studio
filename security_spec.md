# Security Specification — ChromaPress Prepress

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`paperStocks`, `preflightProfiles`, `savedJobs`, `preflightReports`) MUST belong exclusively to the authenticated, email-verified user matching `userId == request.auth.uid` and `data.ownerId == request.auth.uid`.
2. Every subcollection write MUST pass the Master Gate verifying the parent `/users/{userId}` document exists and its `ownerId == request.auth.uid`.
3. `createdAt` MUST equal `request.time` on create and remain immutable (`incoming().createdAt == existing().createdAt`) on update; `updatedAt` MUST equal `request.time` on both create and update.
4. No PII (email, phone, physical address) is stored in Firestore user workspace documents.
5. All string fields enforce strict `.size()` upper bounds, all numeric fields enforce realistic physical/financial domain bounds, and `colorSpaces` arrays are bounded to `1..8` string elements.

## 2. The "Dirty Dozen" Attack Payloads
1. **Identity Spoofing on PaperStock Create**: Authenticated user `alice` creates `/users/alice/paperStocks/s1` with `ownerId: "bob"`. -> `PERMISSION_DENIED`
2. **Cross-Tenant Path Escape**: Authenticated user `alice` writes `/users/bob/paperStocks/s1` with `ownerId: "alice"`. -> `PERMISSION_DENIED`
3. **Unverified Email Bypass**: User with `email_verified: false` attempts to create `/users/alice`. -> `PERMISSION_DENIED`
4. **Shadow Field Injection on Create**: User includes extra ghost key `isAdmin: true` in `PaperStock` payload. -> `PERMISSION_DENIED`
5. **Shadow Update Injection**: User updates `PaperStock` and injects unwhitelisted key `ownerId: "bob"` or `ghostFlag: 1`. -> `PERMISSION_DENIED`
6. **Temporal Spoofing on Create**: User submits client-forged `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. -> `PERMISSION_DENIED`
7. **Immutable Timestamp Tampering on Update**: User attempts to alter `createdAt` during a `SavedJob` update. -> `PERMISSION_DENIED`
8. **ID Poisoning**: User attempts to create `/users/alice/savedJobs/../../admin` or a 200-char malformed ID. -> `PERMISSION_DENIED`
9. **Resource Exhaustion (1MB String)**: User submits a 5,000-char `jobName` or `fileName`. -> `PERMISSION_DENIED`
10. **Array Overflow / Type Poisoning**: User submits `PreflightReport` with 50 items in `colorSpaces` or non-string element `[123]`. -> `PERMISSION_DENIED`
11. **Orphaned Subcollection Write**: User attempts to create `/users/alice/paperStocks/s1` before `/users/alice` workspace document exists. -> `PERMISSION_DENIED`
12. **Cross-User List Scraping**: Authenticated user `bob` runs `list` query on `/users/alice/savedJobs`. -> `PERMISSION_DENIED`
