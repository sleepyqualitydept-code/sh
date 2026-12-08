import assert from 'node:assert/strict';
import { reviewProductionMaterialReadiness } from '../src/utils/productionMaterialReadiness.js';
const orders=[{id:'o1',order_number:'ORD-1',status:'approved',production_order_lines:[{id:'l1',quantity:10,models:{name_ar:'موديل'},production_versions:{bom_version_id:'b1'}}]}];
const components=[{bom_version_id:'b1',material_id:'m1',quantity:2,scrap_percent:5,is_required:true,unit_of_measure:'kg',raw_materials:{material_code:'RM-1',name_ar:'خامة',base_uom:'kg',is_active:true}},{bom_version_id:'b1',material_id:'m1',quantity:1,scrap_percent:0,is_required:true,raw_materials:{material_code:'RM-1',base_uom:'kg',is_active:true}},{bom_version_id:'b1',material_id:'m2',quantity:1,scrap_percent:0,is_required:true,raw_materials:{material_code:'RM-2',base_uom:'pc',is_active:true}}];
const inventory=[{material_id:'m1',warehouse_id:'w1',available_quantity:8},{material_id:'m1',warehouse_id:'w2',available_quantity:5},{material_id:'m2',warehouse_id:'w1',available_quantity:10}];
const reservations=[{material_id:'m1',production_order_line_id:'l1',quantity_reserved:5,quantity_issued:0,quantity_released:0,status:'reserved'},{material_id:'m2',production_order_line_id:null,quantity_reserved:10,quantity_issued:0,quantity_released:0,status:'reserved'}];
const result=reviewProductionMaterialReadiness({productionOrders:orders,bomComponents:components,inventory,reservations});
assert.equal(result.rows.length,1);
assert.equal(result.rows[0].materials[0].required,31);
assert.equal(result.rows[0].materials[0].sourceComponentCount,2);
assert.equal(result.rows[0].materials[0].lineReserved,5);
assert.equal(result.rows[0].materials[0].freeAcrossWarehouses,13);
assert.equal(result.rows[0].materials[0].uncovered,13);
assert.equal(result.rows[0].materials[1].lineReserved,0); // unlinked reservation is not attributed
assert.equal(result.summary.blockedCount,1);
assert.equal(result.summary.materialShortageCount,1);
assert.ok(result.boundaries.includes('read_only_no_reservation_or_issue_created'));
console.log('v1.15.0 production material readiness: PASS');
