# Sleepee Manufacturing, Warranty & Customer Service Platform

Current source candidate: **2.2.2-security-hardening-candidate** (not production-certified).

- Frontend: React + TypeScript + Vite
- Backend: Supabase PostgreSQL, Auth, RLS, Storage and Realtime only
- Arabic RTL first; desktop-first workspace
- Canonical business reference: `docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md`

The source includes manufacturing engineering, BOM/Routing revisions, machine master/capabilities/capacity/shifts/downtime, machine alternatives, planning and supply chain workflows, manufacturing execution, warehouse/inventory controls, quality, serials, warranty, customer service, printing and reporting.

Read `FINAL_PACKAGE_README_AR.md`, `PHASE1_STATUS_AR.md`, and `docs/quality/SLEEPEE_V2_2_2_SECURITY_AUDIT_AR.md` for setup and verified/unverified status.

All proposed SQL migrations 001–038 remain `REVIEW_ONLY`; none has been applied to a live Supabase database. Factory source decisions and live environment tests remain outstanding.


Current source candidate: `2.2.2-security-hardening-candidate`. See `RELEASE_NOTES_v2.2.2_AR.md` and `docs/quality/SLEEPEE_V2_2_2_SECURITY_AUDIT_AR.md`.
