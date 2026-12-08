-- REVIEW_ONLY: additive database-side release guards for BOM and Routing.
-- DO NOT EXECUTE before schema review and successful Staging preflight.
-- This migration does not import or approve any engineering source data.
BEGIN;

CREATE OR REPLACE FUNCTION public.sleepee_v033_validate_engineering_release()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_count integer;
  v_missing integer;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'approved' AND OLD.status = 'draft' THEN
    IF NEW.effective_from IS NULL OR (NEW.effective_to IS NOT NULL AND NEW.effective_to < NEW.effective_from) THEN
      RAISE EXCEPTION 'ENGINEERING_EFFECTIVE_DATE_RANGE_INVALID';
    END IF;

    IF TG_TABLE_NAME = 'product_bom_versions' THEN
      SELECT count(*) INTO v_count
      FROM public.product_bom_components c
      WHERE c.bom_version_id = NEW.id;
      IF v_count = 0 THEN
        RAISE EXCEPTION 'BOM_VERSION_EMPTY';
      END IF;

      SELECT count(*) INTO v_missing
      FROM public.product_bom_components c
      LEFT JOIN public.raw_materials rm ON rm.id = c.material_id
      WHERE c.bom_version_id = NEW.id
        AND c.is_required IS TRUE
        AND (c.material_id IS NULL OR rm.is_active IS DISTINCT FROM TRUE);
      IF v_missing > 0 THEN
        RAISE EXCEPTION 'BOM_REQUIRED_COMPONENT_UNMAPPED';
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.product_bom_components c
        WHERE c.bom_version_id = NEW.id
          AND (c.quantity <= 0 OR length(btrim(c.component_name_ar)) = 0 OR length(btrim(c.unit_of_measure)) = 0
            OR (c.length_cm IS NOT NULL AND c.length_cm <= 0)
            OR (c.width_cm IS NOT NULL AND c.width_cm <= 0)
            OR (c.height_cm IS NOT NULL AND c.height_cm <= 0))
      ) THEN
        RAISE EXCEPTION 'BOM_COMPONENT_DATA_INVALID';
      END IF;
    ELSIF TG_TABLE_NAME = 'manufacturing_routing_versions' THEN
      SELECT count(*) INTO v_count
      FROM public.manufacturing_routing_steps s
      WHERE s.routing_version_id = NEW.id;
      IF v_count = 0 THEN
        RAISE EXCEPTION 'ROUTING_VERSION_EMPTY';
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.manufacturing_routing_steps s
        WHERE s.routing_version_id = NEW.id
          AND (s.step_sequence <= 0
            OR s.department_code NOT IN ('wire_chassis','quilting_tailoring','upholstery_assembly','tape_edge','packaging')
            OR length(btrim(s.operation_name_ar)) = 0
            OR (s.estimated_minutes IS NOT NULL AND s.estimated_minutes <= 0)
            OR (s.measured_minutes IS NOT NULL AND s.measured_minutes <= 0))
      ) THEN
        RAISE EXCEPTION 'ROUTING_STEP_DATA_INVALID';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sleepee_v033_bom_release_guard ON public.product_bom_versions;
CREATE TRIGGER trg_sleepee_v033_bom_release_guard
BEFORE UPDATE OF status ON public.product_bom_versions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v033_validate_engineering_release();

DROP TRIGGER IF EXISTS trg_sleepee_v033_routing_release_guard ON public.manufacturing_routing_versions;
CREATE TRIGGER trg_sleepee_v033_routing_release_guard
BEFORE UPDATE OF status ON public.manufacturing_routing_versions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v033_validate_engineering_release();

REVOKE ALL ON FUNCTION public.sleepee_v033_validate_engineering_release() FROM PUBLIC, anon, authenticated;

COMMIT;
