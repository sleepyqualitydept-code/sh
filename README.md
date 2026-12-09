# Sleepee Manufacturing, Warranty & Customer Service Platform

**Current source package:** `2.4.0-industrial-erp-ui-redesign.1`  
**Release status:** Design-complete source candidate — pending one consolidated acceptance run and live Supabase reconciliation; not Production-certified.

- Frontend: React + TypeScript + Vite
- Backend: Supabase PostgreSQL, Auth, RLS, Storage, RPC and Realtime only
- UI: Arabic RTL-first, English LTR, desktop-first responsive ERP workspace
- Canonical business reference: `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md`

## Start here

1. Read `README_START_HERE_AR.md`.
2. Read `continuity/README_AR.md` and `continuity/blueprint/MASTER_CONTINUATION_BLUEPRINT_AR.md`.
3. Read `RELEASE_NOTES_v2.4.0_INDUSTRIAL_ERP_UI_REDESIGN_AR.md`.
4. Read `docs/quality/SLEEPEE_v2.4.0_INDUSTRIAL_ERP_UI_REDESIGN_AUDIT_AR.md`.
5. Read `docs/deployment/SLEEPEE_FINAL_VALIDATION_AND_SCHEMA_RECONCILIATION_AR.md` before validation or any database action.

## Current UI delivery

The package contains a cross-workspace ERP design system, a unified role-aware app shell, redesigned dashboard and Factory Control Tower, a machine/department resource-oriented production planning board, and a consistent visual grammar across manufacturing engineering, production, supply chain, execution, serialization, printing, warranty, customer service, replacement, reporting and administration.

Planning Gantt is currently **read-only** and shows persisted Supabase schedule slots. It deliberately does not enable drag/reschedule until a safe atomic schedule RPC and its RLS/locking/capacity rules are reviewed.

## One-command source acceptance

Requirements: Node.js `22.12+`, npm `10+`.

From the repository root run only:

```bash
npm run release:acceptance
```

This command performs `npm ci`, then runs in order: TypeScript semantic typecheck → Vite production build → the full regression/contract suite. A failed stage stops the sequence. Evidence is written to `artifacts/final-validation/`.

The command has **not been run on this package in the packaging environment**. Do not infer that TypeScript or Vite passed.

## Database safety and single-migration plan

- Proposed migration files `001–038` remain `REVIEW_ONLY`; their presence or pairing tests do not mean they were applied.
- Dynamic patch `039` remains held in `supabase/hold/` and must not be executed.
- Run the read-only inventory only after source acceptance passes: `supabase/operations/release-freeze/SLEEPEE_RELEASE_SCHEMA_INVENTORY_READ_ONLY.sql`.
- A single target-specific migration can be prepared only after comparing the live inventory, actual migration history, verified backup/restore and Staging rehearsal.
- Once the database contracts are frozen, React/CSS/RTL/navigation redesigns do not require migrations unless they change PostgreSQL, RPC, RLS, Storage or Realtime contracts.

## Release limits

No live Supabase migration, production deployment, physical printer acceptance, factory master-data approval, or Google AI Studio sync is claimed by this source package. Source/UI design delivery is distinct from Production certification.
