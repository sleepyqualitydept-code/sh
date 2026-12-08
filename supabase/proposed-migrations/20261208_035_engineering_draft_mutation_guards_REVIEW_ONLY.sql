-- REVIEW_ONLY: enforce draft-only BOM component and Routing step edits at the database boundary.
-- DO NOT EXECUTE before reviewing the current Supabase schema, policies, and v2.1.5 Staging preflight.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.product_bom_versions') IS NULL
     OR to_regclass('public.product_bom_components') IS NULL
     OR to_regclass('public.manufacturing_routing_versions') IS NULL
     OR to_regclass('public.manufacturing_routing_steps') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V035_PREFLIGHT_FAILED: engineering tables are missing';
  END IF;
  IF to_regprocedure('public.sleepee_v35_require_draft_engineering_parent()') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgname IN ('trg_sleepee_v35_bom_component_draft_guard','trg_sleepee_v35_routing_step_draft_guard') AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'SLEEPEE_V035_PREFLIGHT_FAILED: guard function or trigger already exists; inspect before applying';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v35_require_draft_engineering_parent()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_parent_id uuid;
  v_status text;
  v_parent_table text;
BEGIN
  v_parent_table := CASE
    WHEN TG_TABLE_NAME = 'product_bom_components' THEN 'product_bom_versions'
    WHEN TG_TABLE_NAME = 'manufacturing_routing_steps' THEN 'manufacturing_routing_versions'
    ELSE NULL
  END;
  IF v_parent_table IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V035_UNSUPPORTED_TABLE: %', TG_TABLE_NAME;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_parent_id := OLD.bom_version_id;
    IF TG_TABLE_NAME = 'manufacturing_routing_steps' THEN v_parent_id := OLD.routing_version_id; END IF;
  ELSE
    v_parent_id := NEW.bom_version_id;
    IF TG_TABLE_NAME = 'manufacturing_routing_steps' THEN v_parent_id := NEW.routing_version_id; END IF;
  END IF;

  IF TG_TABLE_NAME = 'product_bom_components' THEN
    SELECT status INTO v_status FROM public.product_bom_versions WHERE id = v_parent_id FOR UPDATE;
  ELSE
    SELECT status INTO v_status FROM public.manufacturing_routing_versions WHERE id = v_parent_id FOR UPDATE;
  END IF;

  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'SLEEPEE_ENGINEERING_VERSION_IMMUTABLE: component/step changes are allowed only while the parent version is draft';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF TG_TABLE_NAME = 'product_bom_components' AND OLD.bom_version_id IS DISTINCT FROM NEW.bom_version_id THEN
      SELECT status INTO v_status FROM public.product_bom_versions WHERE id = OLD.bom_version_id FOR UPDATE;
    ELSIF TG_TABLE_NAME = 'manufacturing_routing_steps' AND OLD.routing_version_id IS DISTINCT FROM NEW.routing_version_id THEN
      SELECT status INTO v_status FROM public.manufacturing_routing_versions WHERE id = OLD.routing_version_id FOR UPDATE;
    ELSE
      RETURN NEW;
    END IF;
    IF v_status IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'SLEEPEE_ENGINEERING_VERSION_IMMUTABLE: moving rows out of a non-draft version is prohibited';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;

CREATE TRIGGER trg_sleepee_v35_bom_component_draft_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.product_bom_components
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v35_require_draft_engineering_parent();

CREATE TRIGGER trg_sleepee_v35_routing_step_draft_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.manufacturing_routing_steps
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v35_require_draft_engineering_parent();

COMMENT ON FUNCTION public.sleepee_v35_require_draft_engineering_parent() IS
'Sleepee v2.1.6: prevents direct component/operation mutations unless parent BOM or Routing version is draft.';

COMMIT;
