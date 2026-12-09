# Sleepee — Source Staging Audit

- Generated: 2026-12-09T09:22:36.121Z
- Status: **STRUCTURE_VALID_SOURCE_APPROVAL_BLOCKED**

| Source | Rows |
|---|---:|
| Raw material master | 251 |
| BOM components | 1260 |
| Model review register | 41 |
| Operating times | 43 |
| Model layer specifications | 23 |
| Construction sections | 272 |

- Engineering review queue: **393 open decisions** (CSV export)

## Approval blockers
- 301 BOM component rows have no unique SAP material mapping
- 4 BOM component rows have negative quantities and require engineering disposition
- 37 models have BOM review status other than صحيح
- 40 models have Routing review status other than صحيح
- 7 raw materials require Arabic description review
- 1 old material codes are duplicated and cannot be treated as unique keys
- 2 operating-time rows are aggregate/unassigned and must not be imported as models
- CAD construction sections are source descriptions, not approved CAD layers
- Source files remain staging-only; no operational master records are inserted or approved by this audit

## Guardrails
- operationalSeedPerformed: NO
- engineeringApprovalPerformed: NO
- sourceRowsModified: NO
- oldMaterialCodeUsedAsUniqueKey: NO
- aggregateOperatingTimeDistributedAcrossDepartments: NO
- constructionSectionsPromotedToCadLayers: NO

This audit validates staging integrity only. It does not approve engineering masters or write to Supabase.
