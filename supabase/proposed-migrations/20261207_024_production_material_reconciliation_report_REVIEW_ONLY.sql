-- Sleepee v1.12.4: order-line material reconciliation read model. REVIEW_ONLY; rehearse on Staging.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.production_order_lines') IS NULL OR to_regclass('public.production_orders') IS NULL
 OR to_regclass('public.production_versions') IS NULL OR to_regclass('public.product_bom_components') IS NULL
 OR to_regclass('public.raw_materials') IS NULL OR to_regclass('public.inventory_reservations') IS NULL
 OR to_regclass('public.inventory_transactions') IS NULL OR to_regclass('public.production_material_waste') IS NULL
 OR to_regclass('public.production_material_returns') IS NULL OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V29_024_PREFLIGHT_FAILED: required BOM, production, inventory and waste/return relations missing';
 END IF;
 IF to_regprocedure('public.sleepee_v29_get_production_material_reconciliation(uuid)') IS NOT NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V29_024_ALREADY_PRESENT: inspect existing reconciliation RPC';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.sleepee_v29_get_production_material_reconciliation(p_production_order_id uuid)
RETURNS TABLE(
 production_order_id uuid, production_order_line_id uuid, order_number text, line_quantity integer,
 material_id uuid, material_code text, material_name text, base_uom text, bom_component_name text,
 planned_quantity numeric, reserved_quantity numeric, outstanding_reserved_quantity numeric,
 gross_issued_quantity numeric, waste_quantity numeric, returned_quantity numeric,
 net_consumed_quantity numeric, good_use_quantity numeric, variance_quantity numeric, mapping_status text
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_role text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 v_role:=public.get_current_user_role();
 IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager','Production Operator','Read Only User') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_production_order_id IS NULL THEN RAISE EXCEPTION 'PRODUCTION_ORDER_ID_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.production_orders po WHERE po.id=p_production_order_id AND po.deleted_at IS NULL) THEN RAISE EXCEPTION 'PRODUCTION_ORDER_NOT_FOUND'; END IF;
 RETURN QUERY
 WITH line_bom AS (
  SELECT pol.production_order_id,pol.id AS line_id,po.order_number,pol.quantity AS line_qty,
         pv.bom_version_id,c.material_id,rm.material_code,rm.name_ar AS material_name,rm.base_uom,
         string_agg(DISTINCT c.component_name_ar, ' / ' ORDER BY c.component_name_ar) AS component_name,
         round(sum(c.quantity*pol.quantity*(1+coalesce(c.scrap_percent,0)/100.0)),5) AS planned_qty,
         CASE WHEN c.material_id IS NULL OR rm.id IS NULL THEN 'UNMAPPED' ELSE 'MAPPED' END AS map_status
  FROM public.production_order_lines pol
  JOIN public.production_orders po ON po.id=pol.production_order_id AND po.deleted_at IS NULL
  LEFT JOIN public.production_versions pv ON pv.id=pol.production_version_id
  LEFT JOIN public.product_bom_components c ON c.bom_version_id=pv.bom_version_id AND c.is_required=true
  LEFT JOIN public.raw_materials rm ON rm.id=c.material_id
  WHERE pol.production_order_id=p_production_order_id
  GROUP BY pol.production_order_id,pol.id,po.order_number,pol.quantity,pv.bom_version_id,c.material_id,rm.id,rm.material_code,rm.name_ar,rm.base_uom
 ), res AS (
  SELECT production_order_line_id,material_id,
   sum(quantity_reserved) AS reserved_qty,
   sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)) AS open_qty
  FROM public.inventory_reservations WHERE production_order_id=p_production_order_id AND production_order_line_id IS NOT NULL
  GROUP BY production_order_line_id,material_id
 ), issued AS (
  SELECT production_order_line_id,material_id,round(sum(-quantity_delta),5) AS issued_qty
  FROM public.inventory_transactions WHERE production_order_line_id IN (SELECT id FROM public.production_order_lines WHERE production_order_id=p_production_order_id)
    AND transaction_type='reservation_issue' GROUP BY production_order_line_id,material_id
 ), waste AS (
  SELECT r.production_order_line_id,r.material_id,round(sum(w.quantity),5) AS waste_qty
  FROM public.production_material_waste w JOIN public.inventory_reservations r ON r.id=w.reservation_id
  WHERE r.production_order_id=p_production_order_id GROUP BY r.production_order_line_id,r.material_id
 ), returned AS (
  SELECT r.production_order_line_id,r.material_id,round(sum(x.quantity),5) AS return_qty
  FROM public.production_material_returns x JOIN public.inventory_reservations r ON r.id=x.reservation_id
  WHERE r.production_order_id=p_production_order_id GROUP BY r.production_order_line_id,r.material_id
 )
 SELECT b.production_order_id,b.line_id,b.order_number,b.line_qty,b.material_id,b.material_code,b.material_name,b.base_uom,b.component_name,
        b.planned_qty,coalesce(r.reserved_qty,0)::numeric,coalesce(r.open_qty,0)::numeric,
        coalesce(i.issued_qty,0)::numeric,coalesce(w.waste_qty,0)::numeric,coalesce(rt.return_qty,0)::numeric,
        (coalesce(i.issued_qty,0)-coalesce(rt.return_qty,0))::numeric AS net_consumed,
        (coalesce(i.issued_qty,0)-coalesce(w.waste_qty,0)-coalesce(rt.return_qty,0))::numeric AS good_use,
        (coalesce(i.issued_qty,0)-coalesce(rt.return_qty,0)-b.planned_qty)::numeric AS variance,
        b.map_status
 FROM line_bom b
 LEFT JOIN res r ON r.production_order_line_id=b.line_id AND r.material_id IS NOT DISTINCT FROM b.material_id
 LEFT JOIN issued i ON i.production_order_line_id=b.line_id AND i.material_id IS NOT DISTINCT FROM b.material_id
 LEFT JOIN waste w ON w.production_order_line_id=b.line_id AND w.material_id IS NOT DISTINCT FROM b.material_id
 LEFT JOIN returned rt ON rt.production_order_line_id=b.line_id AND rt.material_id IS NOT DISTINCT FROM b.material_id
 ORDER BY b.line_id,b.material_code NULLS LAST,b.component_name;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v29_get_production_material_reconciliation(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v29_get_production_material_reconciliation(uuid) TO authenticated;
COMMIT;
