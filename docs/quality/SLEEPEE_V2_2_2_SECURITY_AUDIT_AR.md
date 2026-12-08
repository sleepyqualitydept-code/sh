# Sleepee v2.2.2 — Security Remediation Audit

**Date:** 8 December 2026  
**Base:** v2.2.1 complete source candidate  
**Release:** `2.2.2-security-hardening-candidate`  
**Disposition:** Source candidate only; not production-certified.

## 1. Scope and evidence

The source ZIP was recovered from the current conversation files and verified as a readable ZIP archive. It contained 504 archive entries. The existing v2.2.1 audit and release-gate report were also reviewed. The supplied live-Supabase SQL result files were used as the basis for the previously identified role-null and search-scope findings. No live database write was performed.

## 2. Remediation included in Migration 038

- Replaced 19 current RPC definitions from the reviewed runtime and service-workflow contracts.
- Converted role allow-list checks to explicit fail-closed behavior when `get_current_user_role()` returns NULL.
- Converted Administrator equality checks to `IS DISTINCT FROM`, including the mixed application-audit role predicate.
- Added explicit role scoping to the serial branch of `global_search`; retained the approved role scopes on customer, case, warranty, production, replacement and print-job branches.
- Added a customer/serial consistency guard when an existing warranty activation establishes a different customer for the serial. This does not require a warranty activation where none exists.
- Changed warranty customer matching to reject the case where phone and national ID resolve to different customer records instead of selecting an arbitrary row.
- Serialized yearly replacement-request number allocation with a transaction advisory lock to avoid concurrent duplicate-number races.
- Added a read-only verifier and local static contract tests.

## 3. Historical migrations preserved

Migrations 001–037 and their rollback contracts were preserved unchanged. Migration 038 is additive and marked `REVIEW_ONLY`. `CREATE OR REPLACE FUNCTION` preserves the existing function owner and ACLs; nevertheless, ACLs must be inventoried before and after Staging deployment. The migration contains a schema preflight and does not include table DDL or direct data mutation.

## 4. Local verification

| Check | Result |
|---|---:|
| `node scripts/verify-release.mjs` | PASS |
| `node scripts/test-migration-pairing.mjs` | PASS — 38 migrations / 38 verifiers |
| `node scripts/test-v222-security-hardening.mjs` | PASS — 11/11 assertions |
| `node scripts/verify-all.mjs` | PASS — 58/58 local checks |
| Source syntax transpilation | PASS — 73 files, zero syntax errors |
| PostgreSQL parser/execution | NOT RUN — no PostgreSQL/psql runtime available |
| `npm ci` | NOT VERIFIED — registry operation timed out; offline cache lacks Vite |
| TypeScript typecheck / Vite build | NOT RUN — dependencies unavailable |
| Live Supabase migration / RLS / Auth / Storage / Realtime tests | NOT RUN |

## 5. Known blockers retained

- Live schema drift remains possible: the live database inventory differs from the historical proposed foundation package. Migration 038 must not be applied until its preflight and every function signature/body dependency are reconciled against the exact live database.
- The existing live ACL inventory and SECURITY DEFINER definitions require post-deployment comparison on Staging.
- Storage policies for `labels` and `warranty` remain incomplete per the live audit; no policy has been invented here.
- Public warranty verification still requires abuse/rate-limit protection review.
- Replacement approval and warranty-transfer policy remain blocked by owner decision.
- BOM unmapped rows, negative quantities, ambiguous raw-material names/codes, aggregate operating-time rows, and unresolved model BOM/Routing decisions remain blocked.
- Physical printer verification, end-to-end workflows, backup/restore and concurrency testing remain outstanding.

## 6. Deployment boundary

**Do not execute Migration 038 on production.** First capture the exact live definitions and ACL inventory, reconcile signatures and dependencies, deploy only to a disposable/staging clone, run the paired read-only verifier, and test authenticated users with and without role assignments. Any failed check blocks release.

## 7. Final verdict

**v2.2.2 — SECURITY REMEDIATION SOURCE CANDIDATE.** The identified source-level role-null checks and search scoping were addressed and 58/58 local checks pass. SQL runtime, dependency installation, build, live Supabase, and production certification remain unverified.
