# Sleepee 2.2.1-machine-routing-change-snapshot-candidate — Local Release Gate

- Generated: 2026-12-08T19:10:01.008Z
- Status: **LOCAL_RELEASE_GATES_BLOCKED**

| Check | Status | Exit |
|---|---:|---:|
| Local regression suite | PASS | 0 |
| Release structure and canonical contracts | PASS | 0 |
| Factory source staging audit | PASS | 0 |
| Engineering review queue integrity | PASS | 0 |
| Engineering review decision controls | PASS | 0 |
| Identity-bound engineering review ledger | PASS | 0 |
| Engineering review workbench UI and navigation | PASS | 0 |
| Engineering editing tools and completeness indicators | PASS | 0 |
| BOM/Routing engineering detail comparison | PASS | 0 |
| Machine Master, machine-aware Routing, snapshots and Engineering Change | PASS | 0 |
| Migration/verification pairing | PASS | 0 |
| Source syntax | PASS | 0 |
| TypeScript typecheck | FAIL | 2 |
| Production build | FAIL | 127 |

## External gates not proven by local execution
- supabaseStagingMigrations: NOT_RUN_REQUIRES_OWNER_ENVIRONMENT
- rlsAuthStorageRealtime: NOT_RUN_REQUIRES_OWNER_ENVIRONMENT
- sourceStagingStructure: CHECKED_BY_LOCAL_AUDIT
- sourceEngineeringDataApproval: BLOCKED_REQUIRES_FACTORY_SIGNOFF_AND_UNRESOLVED_MAPPING_REVIEW
- externalMessagingAndOtp: NOT_RUN_REQUIRES_PROVIDER_CREDENTIALS
- physicalPrinterScanner: NOT_RUN_REQUIRES_FACTORY_HARDWARE
- backupRestoreAndLoad: NOT_RUN_REQUIRES_STAGING_INFRASTRUCTURE
- githubAndGoogleAiStudioSync: NOT_RUN_OWNER_REQUESTED_NO_EXTERNAL_SYNC_BEFORE_FINAL_APPROVAL

A local PASS is not a production certification. External gates require the owner Staging environment, approved source data, provider credentials, and physical equipment.
