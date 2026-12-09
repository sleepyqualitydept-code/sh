# Sleepee Manufacturing, Warranty & Customer Service Platform

**Current source package:** `2.2.3-auth-core-readiness.1`  
**Release status:** Source Candidate — not production-certified.

- Frontend: React + TypeScript + Vite
- Backend: Supabase PostgreSQL, Auth, RLS, Storage, RPC and Realtime only
- UI priority: Arabic RTL first; desktop-first workspace
- Canonical business reference: `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md`

## Start here

1. Read `continuity/README_AR.md` for the exact handoff state.
2. Read `RELEASE_NOTES_v2.2.3_AUTH_CORE_READINESS_AR.md`.
3. Read `docs/quality/SLEEPEE_v2.2.3_AUTH_CORE_READINESS_AUDIT_AR.md`.
4. Read `docs/quality/SLEEPEE_SOURCE_SCOPE_COMPLIANCE_AR.md` before expanding modules or changing business scope.
5. Read `docs/deployment/SUPABASE_STAGING_AND_RELEASE_RUNBOOK_AR.md` before any database action.

## Current application areas

The source contains manufacturing engineering, BOM/Routing revision controls, machine master and machine-aware routing, planning and manufacturing execution, material custody and inventory operations, quality/rework/scrap, serial governance, warranty, customer service, replacement workflows, printing, reports, notifications and administrative controls. Presence in source is not proof of live database deployment or end-to-end completion.

## Database safety

- SQL files in `supabase/proposed-migrations/` are review-only proposals, not an executable release migration.
- The separate dynamic `039` security patch is isolated in `supabase/hold/` with a non-executable suffix. It must not be run as supplied.
- A read-only Supabase preflight is in `supabase/operations/`.
- No Supabase migration was applied by this package. A final migration bundle requires a fresh inventory of the actual target project, a verified backup/restore point, Staging rehearsal and explicit owner approval.

## Install and run

Requirements: Node.js 22+, npm 10+.

```bash
npm ci
# create a local .env from .env.example and supply the intended Supabase project values
npm run dev
```

Never place a Supabase `service_role` key in the browser or in `VITE_*` variables.

## Local verification

Run `npm run verify:all`, `npm run verify:release`, `npm run test:migration-pairing`, `npm run typecheck`, and `npm run build`. The first three passed in the packaging environment. Typecheck/build could not be executed there because project npm dependencies were unavailable. The precise results and limitations are recorded in `continuity/evidence/` and the audit report.
