-- ============================================================================
-- SLEEPEE v1.8 — PLANNING + MATERIALS + WAREHOUSE + PROCUREMENT + SIMULATION
-- REVIEW_ONLY. Additive domain foundation. DO NOT RUN until reviewed and tested.
-- Base: v1.7 current foundation + migrations 001-004 + user-confirmed Phases 005-007.
-- This file DOES NOT import/alter historical source values or create fake operational data.
-- It does NOT create new business roles. Current canonical roles remain unchanged.
-- ============================================================================
BEGIN;

DO $$
DECLARE
  v_missing text[] := ARRAY[]::text[];
  v_name text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'models','brands','categories','profiles','user_roles',
    'model_engineering_specs','product_bom_versions','product_bom_components',
    'manufacturing_routing_versions','manufacturing_routing_steps',
    'production_orders','production_order_lines','production_batches','production_batch_lines',
    'serial_numbers','print_jobs','audit_logs'
  ] LOOP
    IF to_regclass('public.' || v_name) IS NULL THEN
      v_missing := array_append(v_missing, v_name);
    END IF;
  END LOOP;
  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'SLEEPEE_V18_PREFLIGHT_FAILED: missing required base tables: %', array_to_string(v_missing, ', ');
  END IF;
  IF to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V18_PREFLIGHT_FAILED: helper public.get_current_user_role() is missing';
  END IF;
  IF to_regclass('public.raw_materials') IS NOT NULL
     OR to_regclass('public.factory_machines') IS NOT NULL
     OR to_regclass('public.production_plans') IS NOT NULL
     OR to_regclass('public.warehouses') IS NOT NULL
     OR to_regclass('public.planning_scenarios') IS NOT NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V18_BLOCKED: a v1.8 object already exists; inspect for partial deployment and do not rerun blindly';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE policyname LIKE 'sleepee_v18_%') THEN
    RAISE EXCEPTION 'SLEEPEE_V18_BLOCKED: v1.8 policy names already exist; inspect deployment state';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1. RAW MATERIAL MASTER (separate from product BOM)
-- ---------------------------------------------------------------------------
CREATE TABLE public.raw_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_code text NOT NULL UNIQUE CHECK (length(trim(material_code)) > 0),
  old_material_code text,
  name_ar text NOT NULL CHECK (length(trim(name_ar)) > 0),
  name_en text,
  material_group text,
  base_uom text NOT NULL CHECK (length(trim(base_uom)) > 0),
  description text,
  source_reference text,
  safety_stock numeric(16,5) NOT NULL DEFAULT 0 CHECK (safety_stock >= 0),
  reorder_point numeric(16,5) NOT NULL DEFAULT 0 CHECK (reorder_point >= 0),
  minimum_order_qty numeric(16,5) CHECK (minimum_order_qty IS NULL OR minimum_order_qty > 0),
  purchase_pack_qty numeric(16,5) CHECK (purchase_pack_qty IS NULL OR purchase_pack_qty > 0),
  lead_time_days integer CHECK (lead_time_days IS NULL OR lead_time_days >= 0),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.raw_material_alternatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  alternative_material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  conversion_factor numeric(16,6) NOT NULL DEFAULT 1 CHECK (conversion_factor > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','under_review','approved','retired')),
  allowed_scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  source_reference text,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT raw_material_alternative_not_self CHECK (source_material_id <> alternative_material_id),
  CONSTRAINT raw_material_alternative_unique UNIQUE (source_material_id, alternative_material_id)
);

-- ---------------------------------------------------------------------------
-- 2. WAREHOUSES, LOCATIONS, SUPPLIERS
-- ---------------------------------------------------------------------------
CREATE TABLE public.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_code text NOT NULL UNIQUE CHECK (length(trim(warehouse_code)) > 0),
  name_ar text NOT NULL,
  name_en text,
  warehouse_type text NOT NULL DEFAULT 'raw_materials' CHECK (warehouse_type IN ('raw_materials','wip','finished_goods','quarantine','returns','other')),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.warehouse_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  location_code text NOT NULL,
  name_ar text,
  name_en text,
  location_type text NOT NULL DEFAULT 'storage' CHECK (location_type IN ('receiving','inspection','storage','production','quarantine','dispatch','other')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT warehouse_location_code_unique UNIQUE (warehouse_id, location_code)
);

CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code text NOT NULL UNIQUE CHECK (length(trim(supplier_code)) > 0),
  supplier_name text NOT NULL CHECK (length(trim(supplier_name)) > 0),
  tax_number text,
  contact_name text,
  phone text,
  email text,
  address text,
  payment_terms text,
  default_currency char(3),
  lead_time_days integer CHECK (lead_time_days IS NULL OR lead_time_days >= 0),
  quality_status text NOT NULL DEFAULT 'pending' CHECK (quality_status IN ('pending','approved','blocked')),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.supplier_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  supplier_item_code text,
  supplier_item_description text,
  supplier_uom text,
  lead_time_days integer CHECK (lead_time_days IS NULL OR lead_time_days >= 0),
  minimum_order_qty numeric(16,5) CHECK (minimum_order_qty IS NULL OR minimum_order_qty > 0),
  pack_qty numeric(16,5) CHECK (pack_qty IS NULL OR pack_qty > 0),
  is_preferred boolean NOT NULL DEFAULT false,
  is_approved boolean NOT NULL DEFAULT false,
  source_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_material_unique UNIQUE (supplier_id, material_id)
);

-- ---------------------------------------------------------------------------
-- 3. MACHINE MASTER, CAPACITY, CALENDAR, DOWNTIME
-- ---------------------------------------------------------------------------
CREATE TABLE public.factory_machines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_code text NOT NULL UNIQUE CHECK (length(trim(machine_code)) > 0),
  name_ar text NOT NULL,
  name_en text,
  department_code text NOT NULL CHECK (department_code IN ('wire_chassis','quilting_tailoring','upholstery_assembly','tape_edge','packaging')),
  machine_group text,
  production_line_type text NOT NULL DEFAULT 'both' CHECK (production_line_type IN ('manual','automatic','both')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','maintenance','blocked')),
  commissioning_date date,
  location text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.machine_capabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id uuid NOT NULL REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  operation_code text NOT NULL,
  operation_name_ar text NOT NULL,
  operation_name_en text,
  supported_material_groups text[] NOT NULL DEFAULT '{}',
  supported_product_scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  production_line_type text NOT NULL DEFAULT 'both' CHECK (production_line_type IN ('manual','automatic','both')),
  constraints_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  source_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT machine_capability_unique UNIQUE (machine_id, operation_code)
);

CREATE TABLE public.machine_capacity_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id uuid NOT NULL REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  operation_code text,
  capacity_unit text NOT NULL CHECK (length(trim(capacity_unit)) > 0),
  output_per_hour numeric(16,5) CHECK (output_per_hour IS NULL OR output_per_hour > 0),
  output_per_cycle numeric(16,5) CHECK (output_per_cycle IS NULL OR output_per_cycle > 0),
  cycle_minutes numeric(12,4) CHECK (cycle_minutes IS NULL OR cycle_minutes > 0),
  setup_minutes numeric(12,4) NOT NULL DEFAULT 0 CHECK (setup_minutes >= 0),
  efficiency_factor numeric(6,4) NOT NULL DEFAULT 1 CHECK (efficiency_factor > 0 AND efficiency_factor <= 1.5),
  effective_from date NOT NULL,
  effective_to date,
  source_reference text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT machine_capacity_dates_valid CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE public.machine_calendar_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id uuid NOT NULL REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  shift_code text NOT NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  shift_start time NOT NULL,
  shift_end time NOT NULL,
  break_minutes integer NOT NULL DEFAULT 0 CHECK (break_minutes >= 0),
  effective_from date NOT NULL,
  effective_to date,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT machine_shift_time_valid CHECK (shift_end <> shift_start),
  CONSTRAINT machine_shift_dates_valid CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE public.machine_downtime_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id uuid NOT NULL REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  downtime_type text NOT NULL CHECK (downtime_type IN ('planned_maintenance','unplanned_breakdown','setup','holiday','other')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','in_progress','completed','cancelled')),
  reason text,
  source_reference text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT machine_downtime_range_valid CHECK (ends_at > starts_at)
);

-- ---------------------------------------------------------------------------
-- 4. CAD / DESIGN VERSIONS / LAYERS / ASSETS
-- ---------------------------------------------------------------------------
CREATE TABLE public.product_design_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id uuid NOT NULL REFERENCES public.models(id) ON DELETE RESTRICT,
  design_code text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','under_review','approved','retired')),
  view_mode text NOT NULL DEFAULT '2d' CHECK (view_mode IN ('2d','3d','hybrid')),
  canvas_width_mm numeric(12,3),
  canvas_length_mm numeric(12,3),
  canvas_height_mm numeric(12,3),
  design_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  preview_storage_path text,
  source_reference text,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  effective_from date,
  effective_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_design_version_unique UNIQUE (model_id, design_code),
  CONSTRAINT product_design_dimensions_positive CHECK (
    (canvas_width_mm IS NULL OR canvas_width_mm > 0) AND
    (canvas_length_mm IS NULL OR canvas_length_mm > 0) AND
    (canvas_height_mm IS NULL OR canvas_height_mm > 0)
  ),
  CONSTRAINT product_design_effective_dates_valid CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to >= effective_from)
);

CREATE TABLE public.product_design_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  design_version_id uuid NOT NULL REFERENCES public.product_design_versions(id) ON DELETE RESTRICT,
  asset_type text NOT NULL CHECK (asset_type IN ('fabric','quilting','logo','layer_photo','reference_drawing','render_2d','render_3d','other')),
  storage_bucket text NOT NULL DEFAULT 'product-designs' CHECK (storage_bucket = 'product-designs'),
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text,
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  alt_text text,
  source_reference text,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.product_design_layers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  design_version_id uuid NOT NULL REFERENCES public.product_design_versions(id) ON DELETE RESTRICT,
  layer_code text,
  layer_name_ar text NOT NULL,
  layer_name_en text,
  layer_type text NOT NULL CHECK (layer_type IN ('fabric','foam','spring','felt','glue','quilting','border','logo','label','other')),
  display_order integer NOT NULL CHECK (display_order > 0),
  face_scope text CHECK (face_scope IS NULL OR face_scope IN ('top','bottom','side','both','internal','all','not_applicable')),
  thickness_mm numeric(12,3) CHECK (thickness_mm IS NULL OR thickness_mm > 0),
  material_id uuid REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  bom_component_id uuid REFERENCES public.product_bom_components(id) ON DELETE RESTRICT,
  asset_id uuid REFERENCES public.product_design_assets(id) ON DELETE RESTRICT,
  layer_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_reference text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_design_layer_order_unique UNIQUE (design_version_id, display_order)
);

-- ---------------------------------------------------------------------------
-- 5. LINK MATERIAL / DIMENSIONS / MACHINE TO EXISTING ENGINEERING TABLES
-- ---------------------------------------------------------------------------
ALTER TABLE public.model_engineering_specs
  ADD COLUMN IF NOT EXISTS width_cm numeric(10,3),
  ADD COLUMN IF NOT EXISTS length_cm numeric(10,3),
  ADD COLUMN IF NOT EXISTS height_cm numeric(10,3),
  ADD COLUMN IF NOT EXISTS dimension_source_status text NOT NULL DEFAULT 'not_reviewed';

ALTER TABLE public.model_engineering_specs
  ADD CONSTRAINT model_engineering_dimension_status_check
  CHECK (dimension_source_status IN ('not_reviewed','complete','partial','source_conflict','not_applicable'));

ALTER TABLE public.model_engineering_specs
  ADD CONSTRAINT model_engineering_dimensions_positive_check
  CHECK ((width_cm IS NULL OR width_cm > 0) AND (length_cm IS NULL OR length_cm > 0) AND (height_cm IS NULL OR height_cm > 0));

ALTER TABLE public.product_bom_components
  ADD COLUMN IF NOT EXISTS material_id uuid REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS scrap_percent numeric(8,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dimension_review_status text NOT NULL DEFAULT 'not_reviewed';

ALTER TABLE public.product_bom_components
  ADD CONSTRAINT product_bom_component_scrap_percent_check CHECK (scrap_percent >= 0 AND scrap_percent <= 100);
ALTER TABLE public.product_bom_components
  ADD CONSTRAINT product_bom_component_dimension_status_check
  CHECK (dimension_review_status IN ('not_reviewed','complete','partial','not_applicable','source_conflict'));

ALTER TABLE public.manufacturing_routing_steps
  ADD COLUMN IF NOT EXISTS machine_id uuid REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS operation_code text,
  ADD COLUMN IF NOT EXISTS setup_minutes numeric(12,3) CHECK (setup_minutes IS NULL OR setup_minutes >= 0),
  ADD COLUMN IF NOT EXISTS production_line_type text CHECK (production_line_type IS NULL OR production_line_type IN ('manual','automatic','both'));

CREATE TABLE public.routing_step_machine_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  routing_step_id uuid NOT NULL REFERENCES public.manufacturing_routing_steps(id) ON DELETE RESTRICT,
  machine_id uuid NOT NULL REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  priority smallint NOT NULL DEFAULT 1 CHECK (priority > 0),
  is_preferred boolean NOT NULL DEFAULT false,
  allowed_line_type text NOT NULL DEFAULT 'both' CHECK (allowed_line_type IN ('manual','automatic','both')),
  selection_reason text,
  valid_scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routing_step_machine_option_unique UNIQUE (routing_step_id, machine_id),
  CONSTRAINT routing_step_machine_priority_unique UNIQUE (routing_step_id, priority)
);

-- ---------------------------------------------------------------------------
-- 6. PRODUCTION VERSIONS (BOM + ROUTING + DESIGN + LINE TYPE)
-- ---------------------------------------------------------------------------
CREATE TABLE public.production_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id uuid NOT NULL REFERENCES public.models(id) ON DELETE RESTRICT,
  version_code text NOT NULL,
  bom_version_id uuid NOT NULL REFERENCES public.product_bom_versions(id) ON DELETE RESTRICT,
  routing_version_id uuid NOT NULL REFERENCES public.manufacturing_routing_versions(id) ON DELETE RESTRICT,
  design_version_id uuid REFERENCES public.product_design_versions(id) ON DELETE RESTRICT,
  production_line_type text NOT NULL CHECK (production_line_type IN ('manual','automatic')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','under_review','approved','retired')),
  is_default boolean NOT NULL DEFAULT false,
  effective_from date,
  effective_to date,
  approval_notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_version_code_unique UNIQUE (model_id, version_code),
  CONSTRAINT production_version_effective_dates_valid CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to >= effective_from)
);

CREATE OR REPLACE FUNCTION public.sleepee_v18_validate_production_version_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_bom_model uuid; v_routing_model uuid; v_design_model uuid; v_bom_status text; v_routing_status text;
BEGIN
  SELECT model_id, status INTO v_bom_model, v_bom_status FROM public.product_bom_versions WHERE id = NEW.bom_version_id;
  SELECT model_id, status INTO v_routing_model, v_routing_status FROM public.manufacturing_routing_versions WHERE id = NEW.routing_version_id;
  IF v_bom_model IS DISTINCT FROM NEW.model_id OR v_routing_model IS DISTINCT FROM NEW.model_id THEN
    RAISE EXCEPTION 'PRODUCTION_VERSION_MODEL_MISMATCH: BOM, Routing and Production Version must reference the same model';
  END IF;
  IF NEW.design_version_id IS NOT NULL THEN
    SELECT model_id INTO v_design_model FROM public.product_design_versions WHERE id = NEW.design_version_id;
    IF v_design_model IS DISTINCT FROM NEW.model_id THEN
      RAISE EXCEPTION 'PRODUCTION_VERSION_DESIGN_MODEL_MISMATCH: design version belongs to another model';
    END IF;
  END IF;
  IF NEW.status = 'approved' AND (v_bom_status <> 'approved' OR v_routing_status <> 'approved') THEN
    RAISE EXCEPTION 'PRODUCTION_VERSION_APPROVAL_BLOCKED: BOM and Routing versions must both be approved first';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v18_validate_production_version_refs
BEFORE INSERT OR UPDATE OF model_id, bom_version_id, routing_version_id, design_version_id, status
ON public.production_versions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v18_validate_production_version_refs();

-- ---------------------------------------------------------------------------
-- 7. PRODUCTION PLANS / PLAN LINES / MACHINE SCHEDULE
-- ---------------------------------------------------------------------------
CREATE TABLE public.production_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_number text NOT NULL UNIQUE,
  plan_name text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','under_review','approved','scheduled','in_progress','partially_completed','completed','cancelled')),
  horizon_start date NOT NULL,
  horizon_end date NOT NULL,
  planning_mode text NOT NULL DEFAULT 'finite' CHECK (planning_mode IN ('finite','infinite')),
  source_scenario_id uuid,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_plan_horizon_valid CHECK (horizon_end >= horizon_start)
);

CREATE TABLE public.production_plan_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.production_plans(id) ON DELETE RESTRICT,
  line_no integer NOT NULL CHECK (line_no > 0),
  product_type_id uuid NOT NULL REFERENCES public.product_types(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE RESTRICT,
  model_id uuid NOT NULL REFERENCES public.models(id) ON DELETE RESTRICT,
  mattress_size_id uuid REFERENCES public.mattress_sizes(id) ON DELETE RESTRICT,
  production_version_id uuid REFERENCES public.production_versions(id) ON DELETE RESTRICT,
  width_cm numeric(10,3),
  length_cm numeric(10,3),
  height_cm numeric(10,3),
  planned_quantity integer NOT NULL CHECK (planned_quantity > 0),
  priority integer NOT NULL DEFAULT 100 CHECK (priority > 0),
  planned_start date,
  planned_finish date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','scheduled','in_progress','partially_completed','completed','cancelled','on_hold')),
  source_type text NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual','quick_entry','simulator','forecast','project')),
  source_reference text,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_plan_line_no_unique UNIQUE (plan_id, line_no),
  CONSTRAINT production_plan_line_dates_valid CHECK (planned_finish IS NULL OR planned_start IS NULL OR planned_finish >= planned_start),
  CONSTRAINT production_plan_line_dimensions_positive CHECK ((width_cm IS NULL OR width_cm > 0) AND (length_cm IS NULL OR length_cm > 0) AND (height_cm IS NULL OR height_cm > 0))
);

ALTER TABLE public.production_plans
  ADD CONSTRAINT production_plan_source_scenario_fk FOREIGN KEY (source_scenario_id) REFERENCES public.planning_scenarios(id) ON DELETE RESTRICT;

ALTER TABLE public.production_order_lines
  ADD COLUMN IF NOT EXISTS production_plan_line_id uuid REFERENCES public.production_plan_lines(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS production_version_id uuid REFERENCES public.production_versions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS engineering_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.sleepee_v18_validate_order_line_version()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_model uuid; v_status text; p_model uuid; p_status text;
BEGIN
  IF NEW.production_version_id IS NOT NULL THEN
    SELECT model_id, status INTO v_model, v_status FROM public.production_versions WHERE id = NEW.production_version_id;
    IF v_model IS DISTINCT FROM NEW.model_id THEN
      RAISE EXCEPTION 'ORDER_LINE_PRODUCTION_VERSION_MODEL_MISMATCH: selected Production Version belongs to another model';
    END IF;
    IF v_status <> 'approved' THEN
      RAISE EXCEPTION 'ORDER_LINE_PRODUCTION_VERSION_NOT_APPROVED: production order lines can only bind to an approved Production Version';
    END IF;
  END IF;
  IF NEW.production_plan_line_id IS NOT NULL THEN
    SELECT model_id, status INTO p_model, p_status FROM public.production_plan_lines WHERE id = NEW.production_plan_line_id;
    IF p_model IS DISTINCT FROM NEW.model_id THEN
      RAISE EXCEPTION 'ORDER_LINE_PLAN_MODEL_MISMATCH: plan line belongs to another model';
    END IF;
    IF p_status NOT IN ('approved','scheduled','in_progress','partially_completed') THEN
      RAISE EXCEPTION 'ORDER_LINE_PLAN_NOT_RELEASED: plan line is not released for production';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v18_validate_order_line_version
BEFORE INSERT OR UPDATE OF model_id, production_version_id, production_plan_line_id
ON public.production_order_lines
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v18_validate_order_line_version();

CREATE TABLE public.production_schedule_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_line_id uuid NOT NULL REFERENCES public.production_plan_lines(id) ON DELETE RESTRICT,
  machine_id uuid NOT NULL REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  slot_sequence integer NOT NULL CHECK (slot_sequence > 0),
  scheduled_start timestamptz NOT NULL,
  scheduled_end timestamptz NOT NULL,
  scheduled_quantity numeric(16,5) NOT NULL CHECK (scheduled_quantity > 0),
  capacity_unit text NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','released','in_progress','completed','cancelled','blocked')),
  production_order_id uuid REFERENCES public.production_orders(id) ON DELETE RESTRICT,
  actual_start timestamptz,
  actual_end timestamptz,
  actual_quantity numeric(16,5) CHECK (actual_quantity IS NULL OR actual_quantity >= 0),
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_schedule_slot_time_valid CHECK (scheduled_end > scheduled_start),
  CONSTRAINT production_schedule_slot_seq_unique UNIQUE (plan_line_id, slot_sequence)
);

-- ---------------------------------------------------------------------------
-- 8. INVENTORY LOTS / LEDGER / RESERVATIONS
-- ---------------------------------------------------------------------------
CREATE TABLE public.inventory_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  lot_number text NOT NULL,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  received_at timestamptz,
  manufactured_at date,
  expires_at date,
  quality_status text NOT NULL DEFAULT 'quarantine' CHECK (quality_status IN ('quarantine','accepted','rejected','blocked')),
  source_reference text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inventory_lot_material_number_unique UNIQUE (material_id, lot_number)
);

CREATE TABLE public.inventory_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  location_id uuid REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT,
  lot_id uuid REFERENCES public.inventory_lots(id) ON DELETE RESTRICT,
  transaction_type text NOT NULL CHECK (transaction_type IN ('opening_balance','receipt','issue','transfer_in','transfer_out','adjustment_in','adjustment_out','reservation_issue','return_in','reversal')),
  quantity_delta numeric(16,5) NOT NULL CHECK (quantity_delta <> 0),
  base_uom text NOT NULL,
  source_document_type text,
  source_document_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.sleepee_v18_block_inventory_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'INVENTORY_LEDGER_IMMUTABLE: stock transactions are append-only; post a reversal transaction instead of update/delete';
END;
$$;
CREATE TRIGGER trg_sleepee_v18_inventory_ledger_no_update
BEFORE UPDATE OR DELETE ON public.inventory_transactions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v18_block_inventory_ledger_mutation();

CREATE TABLE public.inventory_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  plan_line_id uuid REFERENCES public.production_plan_lines(id) ON DELETE RESTRICT,
  production_order_id uuid REFERENCES public.production_orders(id) ON DELETE RESTRICT,
  quantity_reserved numeric(16,5) NOT NULL CHECK (quantity_reserved > 0),
  quantity_issued numeric(16,5) NOT NULL DEFAULT 0 CHECK (quantity_issued >= 0),
  quantity_released numeric(16,5) NOT NULL DEFAULT 0 CHECK (quantity_released >= 0),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','partially_issued','issued','released','cancelled')),
  reserved_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  CONSTRAINT inventory_reservation_amounts_valid CHECK (quantity_issued + quantity_released <= quantity_reserved)
);

-- ---------------------------------------------------------------------------
-- 9. MRP RUNS / NET MATERIAL REQUIREMENTS
-- ---------------------------------------------------------------------------
CREATE TABLE public.material_plan_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_number text NOT NULL UNIQUE,
  plan_id uuid NOT NULL REFERENCES public.production_plans(id) ON DELETE RESTRICT,
  as_of_date date NOT NULL DEFAULT current_date,
  horizon_start date,
  horizon_end date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','calculated','reviewed','approved','closed','cancelled')),
  input_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  calculated_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT material_plan_horizon_valid CHECK (horizon_end IS NULL OR horizon_start IS NULL OR horizon_end >= horizon_start)
);

CREATE TABLE public.material_plan_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.material_plan_runs(id) ON DELETE RESTRICT,
  material_id uuid REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  source_component_code text,
  source_component_name text,
  need_by_date date,
  gross_requirement numeric(16,5) NOT NULL DEFAULT 0 CHECK (gross_requirement >= 0),
  on_hand_quantity numeric(16,5) NOT NULL DEFAULT 0 CHECK (on_hand_quantity >= 0),
  reserved_quantity numeric(16,5) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  expected_receipts numeric(16,5) NOT NULL DEFAULT 0 CHECK (expected_receipts >= 0),
  net_requirement numeric(16,5) NOT NULL DEFAULT 0 CHECK (net_requirement >= 0),
  suggested_purchase_quantity numeric(16,5) NOT NULL DEFAULT 0 CHECK (suggested_purchase_quantity >= 0),
  base_uom text,
  mapping_status text NOT NULL DEFAULT 'mapped' CHECK (mapping_status IN ('mapped','unmapped_material','unit_conversion_needed','source_conflict','review_required')),
  requirement_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  linked_requisition_line_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 10. PROCUREMENT: PR -> PO -> GRN
-- ---------------------------------------------------------------------------
CREATE TABLE public.purchase_requisitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requisition_number text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','under_review','approved','partially_ordered','ordered','closed','rejected','cancelled')),
  requested_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  requested_at timestamptz NOT NULL DEFAULT now(),
  required_by date,
  source_mrp_run_id uuid REFERENCES public.material_plan_runs(id) ON DELETE RESTRICT,
  reason text,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.purchase_requisition_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requisition_id uuid NOT NULL REFERENCES public.purchase_requisitions(id) ON DELETE RESTRICT,
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  mrp_requirement_id uuid REFERENCES public.material_plan_requirements(id) ON DELETE RESTRICT,
  requested_quantity numeric(16,5) NOT NULL CHECK (requested_quantity > 0),
  base_uom text NOT NULL,
  preferred_supplier_id uuid REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  required_by date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_number text NOT NULL UNIQUE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','sent','partially_received','received','closed','rejected','cancelled')),
  order_date date NOT NULL DEFAULT current_date,
  expected_delivery_date date,
  currency_code char(3),
  payment_terms text,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  supplier_reference text,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.purchase_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  requisition_line_id uuid REFERENCES public.purchase_requisition_lines(id) ON DELETE RESTRICT,
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  ordered_quantity numeric(16,5) NOT NULL CHECK (ordered_quantity > 0),
  received_quantity numeric(16,5) NOT NULL DEFAULT 0 CHECK (received_quantity >= 0),
  rejected_quantity numeric(16,5) NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
  order_uom text NOT NULL,
  unit_price numeric(16,5) CHECK (unit_price IS NULL OR unit_price >= 0),
  currency_code char(3),
  expected_delivery_date date,
  notes text,
  CONSTRAINT po_line_receipt_amounts_valid CHECK (received_quantity + rejected_quantity <= ordered_quantity)
);

CREATE TABLE public.goods_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','under_inspection','posted','rejected','cancelled')),
  received_at timestamptz NOT NULL DEFAULT now(),
  received_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  quality_checked_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  quality_checked_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.goods_receipt_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id uuid NOT NULL REFERENCES public.goods_receipts(id) ON DELETE RESTRICT,
  purchase_order_line_id uuid NOT NULL REFERENCES public.purchase_order_lines(id) ON DELETE RESTRICT,
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  location_id uuid REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT,
  lot_id uuid REFERENCES public.inventory_lots(id) ON DELETE RESTRICT,
  received_quantity numeric(16,5) NOT NULL CHECK (received_quantity > 0),
  accepted_quantity numeric(16,5) NOT NULL DEFAULT 0 CHECK (accepted_quantity >= 0),
  rejected_quantity numeric(16,5) NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
  base_uom text NOT NULL,
  quality_notes text,
  CONSTRAINT grn_line_quality_amounts_valid CHECK (accepted_quantity + rejected_quantity <= received_quantity)
);

ALTER TABLE public.material_plan_requirements
  ADD CONSTRAINT material_plan_requirement_requisition_line_fk
  FOREIGN KEY (linked_requisition_line_id) REFERENCES public.purchase_requisition_lines(id) ON DELETE RESTRICT;

-- ---------------------------------------------------------------------------
-- 11. COST RATE CARDS (manual/effective-dated; no historical price import)
-- ---------------------------------------------------------------------------
CREATE TABLE public.material_cost_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  unit_cost numeric(16,5) NOT NULL CHECK (unit_cost >= 0),
  currency_code char(3) NOT NULL,
  cost_source text NOT NULL CHECK (cost_source IN ('supplier_quote','purchase_invoice','manual_approved','standard_cost')),
  source_reference text,
  effective_from date NOT NULL,
  effective_to date,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT material_cost_rate_dates_valid CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE public.machine_cost_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id uuid NOT NULL REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  cost_per_hour numeric(16,5) NOT NULL CHECK (cost_per_hour >= 0),
  currency_code char(3) NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  source_reference text,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT machine_cost_rate_dates_valid CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE public.labor_cost_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_code text NOT NULL CHECK (department_code IN ('wire_chassis','quilting_tailoring','upholstery_assembly','tape_edge','packaging')),
  labor_grade text,
  cost_per_hour numeric(16,5) NOT NULL CHECK (cost_per_hour >= 0),
  currency_code char(3) NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  source_reference text,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT labor_cost_rate_dates_valid CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

-- ---------------------------------------------------------------------------
-- 12. PLANNING SCENARIOS / SIMULATION OUTPUTS
-- ---------------------------------------------------------------------------
CREATE TABLE public.planning_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_code text NOT NULL UNIQUE,
  scenario_name text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','running','calculated','under_review','approved_for_plan','archived','failed')),
  horizon_start date NOT NULL,
  horizon_end date NOT NULL,
  planning_mode text NOT NULL DEFAULT 'finite' CHECK (planning_mode IN ('finite','infinite')),
  assumptions jsonb NOT NULL DEFAULT '{}'::jsonb,
  input_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  result_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  engine_version text,
  source_plan_id uuid REFERENCES public.production_plans(id) ON DELETE RESTRICT,
  promoted_plan_id uuid REFERENCES public.production_plans(id) ON DELETE RESTRICT,
  created_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT planning_scenario_horizon_valid CHECK (horizon_end >= horizon_start)
);

CREATE TABLE public.planning_scenario_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_id uuid NOT NULL REFERENCES public.planning_scenarios(id) ON DELETE RESTRICT,
  line_no integer NOT NULL CHECK (line_no > 0),
  model_id uuid NOT NULL REFERENCES public.models(id) ON DELETE RESTRICT,
  production_version_id uuid REFERENCES public.production_versions(id) ON DELETE RESTRICT,
  product_type_id uuid REFERENCES public.product_types(id) ON DELETE RESTRICT,
  mattress_size_id uuid REFERENCES public.mattress_sizes(id) ON DELETE RESTRICT,
  planned_quantity integer NOT NULL CHECK (planned_quantity > 0),
  target_unit_price numeric(16,5) CHECK (target_unit_price IS NULL OR target_unit_price >= 0),
  currency_code char(3),
  due_date date,
  priority integer NOT NULL DEFAULT 100 CHECK (priority > 0),
  assumptions jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  CONSTRAINT planning_scenario_line_unique UNIQUE (scenario_id, line_no)
);

CREATE TABLE public.planning_scenario_machine_loads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_id uuid NOT NULL REFERENCES public.planning_scenarios(id) ON DELETE RESTRICT,
  machine_id uuid NOT NULL REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  operation_code text,
  required_minutes numeric(16,5) NOT NULL DEFAULT 0 CHECK (required_minutes >= 0),
  available_minutes numeric(16,5) NOT NULL DEFAULT 0 CHECK (available_minutes >= 0),
  utilization_percent numeric(8,3) CHECK (utilization_percent IS NULL OR utilization_percent >= 0),
  bottleneck_flag boolean NOT NULL DEFAULT false,
  alternative_machine_id uuid REFERENCES public.factory_machines(id) ON DELETE RESTRICT,
  result_details jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE public.planning_scenario_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_id uuid NOT NULL REFERENCES public.planning_scenarios(id) ON DELETE RESTRICT,
  scenario_line_id uuid REFERENCES public.planning_scenario_lines(id) ON DELETE RESTRICT,
  cost_type text NOT NULL CHECK (cost_type IN ('material','machine','labor','scrap','overhead','packaging','other')),
  amount numeric(18,5) NOT NULL CHECK (amount >= 0),
  currency_code char(3) NOT NULL,
  source_reference text,
  calculation_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 13. INDEXES
-- ---------------------------------------------------------------------------
CREATE INDEX idx_raw_materials_active_group ON public.raw_materials(is_active, material_group);
CREATE INDEX idx_supplier_materials_material ON public.supplier_materials(material_id, is_approved);
CREATE INDEX idx_factory_machines_department_status ON public.factory_machines(department_code, status);
CREATE INDEX idx_machine_capabilities_operation ON public.machine_capabilities(operation_code, is_active);
CREATE INDEX idx_machine_capacity_effective ON public.machine_capacity_rates(machine_id, effective_from, effective_to);
CREATE INDEX idx_product_design_versions_model_status ON public.product_design_versions(model_id, status);
CREATE INDEX idx_product_design_layers_version_order ON public.product_design_layers(design_version_id, display_order);
CREATE INDEX idx_production_versions_model_status ON public.production_versions(model_id, status);
CREATE INDEX idx_production_plans_status_horizon ON public.production_plans(status, horizon_start, horizon_end);
CREATE INDEX idx_production_plan_lines_plan_priority ON public.production_plan_lines(plan_id, priority, line_no);
CREATE INDEX idx_production_schedule_machine_time ON public.production_schedule_slots(machine_id, scheduled_start, scheduled_end);
CREATE INDEX idx_inventory_txn_material_warehouse_date ON public.inventory_transactions(material_id, warehouse_id, occurred_at);
CREATE INDEX idx_inventory_reservations_material_status ON public.inventory_reservations(material_id, status);
CREATE INDEX idx_material_plan_runs_plan_date ON public.material_plan_runs(plan_id, as_of_date DESC);
CREATE INDEX idx_material_plan_requirements_run_material ON public.material_plan_requirements(run_id, material_id);
CREATE INDEX idx_purchase_orders_supplier_status ON public.purchase_orders(supplier_id, status);
CREATE INDEX idx_goods_receipts_po ON public.goods_receipts(purchase_order_id, status);
CREATE INDEX idx_planning_scenarios_status_horizon ON public.planning_scenarios(status, horizon_start, horizon_end);

-- ---------------------------------------------------------------------------
-- 14. OPERATIONAL VIEWS. SECURITY INVOKER so base-table RLS remains in effect.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.vw_inventory_position
WITH (security_invoker = true)
AS
-- Reservations currently reference a warehouse but not a location/lot.
-- Therefore inventory availability must be reported at material+warehouse grain.
-- Returning lot/location rows here would subtract the same reservation repeatedly.
WITH on_hand AS (
  SELECT material_id, warehouse_id,
         SUM(quantity_delta) AS on_hand_quantity,
         MAX(base_uom) AS base_uom
  FROM public.inventory_transactions
  GROUP BY material_id, warehouse_id
), reserved AS (
  SELECT material_id, warehouse_id,
         SUM(GREATEST(quantity_reserved - quantity_issued - quantity_released, 0)) AS reserved_quantity
  FROM public.inventory_reservations
  WHERE status IN ('reserved','partially_issued')
  GROUP BY material_id, warehouse_id
)
SELECT oh.material_id, rm.material_code, rm.name_ar AS material_name_ar,
       oh.warehouse_id, w.warehouse_code, w.name_ar AS warehouse_name_ar,
       oh.on_hand_quantity, COALESCE(r.reserved_quantity,0) AS reserved_quantity,
       oh.on_hand_quantity - COALESCE(r.reserved_quantity,0) AS available_quantity,
       oh.base_uom
FROM on_hand oh
JOIN public.raw_materials rm ON rm.id = oh.material_id
JOIN public.warehouses w ON w.id = oh.warehouse_id
LEFT JOIN reserved r ON r.material_id = oh.material_id AND r.warehouse_id = oh.warehouse_id;

CREATE OR REPLACE VIEW public.vw_purchase_open_supply
WITH (security_invoker = true)
AS
SELECT pol.material_id, po.expected_delivery_date,
       SUM(GREATEST(pol.ordered_quantity - pol.received_quantity - pol.rejected_quantity,0)) AS open_quantity,
       pol.order_uom AS base_uom,
       po.id AS purchase_order_id,
       po.purchase_order_number,
       po.status
FROM public.purchase_order_lines pol
JOIN public.purchase_orders po ON po.id = pol.purchase_order_id
WHERE po.status IN ('approved','sent','partially_received')
GROUP BY pol.material_id, po.expected_delivery_date, pol.order_uom, po.id, po.purchase_order_number, po.status;

CREATE OR REPLACE VIEW public.vw_production_batch_progress
WITH (security_invoker = true)
AS
WITH allocated AS (
  SELECT batch_id, SUM(quantity) AS allocated_quantity
  FROM public.production_batch_lines
  GROUP BY batch_id
), serials AS (
  SELECT batch_id,
         COUNT(*) AS serial_count,
         COUNT(*) FILTER (WHERE status = 'printed') AS printed_serial_count,
         COUNT(*) FILTER (WHERE status = 'generated') AS generated_serial_count
  FROM public.serial_numbers
  GROUP BY batch_id
)
SELECT b.id AS batch_id, b.batch_number, b.production_order_id, b.status,
       COALESCE(a.allocated_quantity,0) AS allocated_quantity,
       COALESCE(s.serial_count,0) AS serial_count,
       COALESCE(s.printed_serial_count,0) AS printed_serial_count,
       COALESCE(s.generated_serial_count,0) AS generated_serial_count,
       b.created_at
FROM public.production_batches b
LEFT JOIN allocated a ON a.batch_id = b.id
LEFT JOIN serials s ON s.batch_id = b.id;

CREATE OR REPLACE VIEW public.vw_production_plan_line_progress
WITH (security_invoker = true)
AS
WITH ordered AS (
  SELECT production_plan_line_id, SUM(quantity) AS ordered_quantity
  FROM public.production_order_lines
  WHERE production_plan_line_id IS NOT NULL
  GROUP BY production_plan_line_id
), batch_progress_by_order_line AS (
  SELECT bl.production_order_line_id,
         SUM(bl.quantity) FILTER (WHERE b.status = 'completed') AS completed_quantity,
         SUM(bl.quantity) FILTER (WHERE b.status IN ('created','serialized','printed')) AS in_process_quantity
  FROM public.production_batch_lines bl
  JOIN public.production_batches b ON b.id = bl.batch_id
  GROUP BY bl.production_order_line_id
), batch_progress_by_plan_line AS (
  SELECT pol.production_plan_line_id,
         SUM(bp.in_process_quantity) AS in_process_quantity,
         SUM(bp.completed_quantity) AS completed_quantity
  FROM public.production_order_lines pol
  JOIN batch_progress_by_order_line bp ON bp.production_order_line_id = pol.id
  WHERE pol.production_plan_line_id IS NOT NULL
  GROUP BY pol.production_plan_line_id
)
SELECT pl.id AS plan_line_id, pl.plan_id, pl.line_no, pl.model_id,
       pl.planned_quantity,
       COALESCE(o.ordered_quantity,0) AS ordered_quantity,
       COALESCE(bp.in_process_quantity,0) AS in_process_quantity,
       COALESCE(bp.completed_quantity,0) AS completed_quantity,
       GREATEST(pl.planned_quantity - COALESCE(bp.completed_quantity,0),0) AS remaining_to_complete,
       pl.status
FROM public.production_plan_lines pl
LEFT JOIN ordered o ON o.production_plan_line_id = pl.id
LEFT JOIN batch_progress_by_plan_line bp ON bp.production_plan_line_id = pl.id;

-- ---------------------------------------------------------------------------
-- 15. STORAGE BUCKET FOR PRIVATE PRODUCT DESIGN ASSETS
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-designs','product-designs',false)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 16. RLS + GRANTS. Canonical current roles only; no anon data access.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'raw_materials','raw_material_alternatives','warehouses','warehouse_locations','suppliers','supplier_materials',
    'factory_machines','machine_capabilities','machine_capacity_rates','machine_calendar_shifts','machine_downtime_windows',
    'product_design_versions','product_design_assets','product_design_layers','routing_step_machine_options','production_versions',
    'production_plans','production_plan_lines','production_schedule_slots','inventory_lots','inventory_transactions','inventory_reservations',
    'material_plan_runs','material_plan_requirements','purchase_requisitions','purchase_requisition_lines','purchase_orders','purchase_order_lines',
    'goods_receipts','goods_receipt_lines','material_cost_rates','machine_cost_rates','labor_cost_rates','planning_scenarios',
    'planning_scenario_lines','planning_scenario_machine_loads','planning_scenario_costs'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
END $$;

-- Read policies: operational roles can read basic machine/material/warehouse/plan data.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'raw_materials','warehouses','warehouse_locations','factory_machines','machine_capabilities','machine_capacity_rates',
    'machine_calendar_shifts','machine_downtime_windows','product_design_versions','product_design_assets','product_design_layers',
    'routing_step_machine_options','production_versions','production_plans','production_plan_lines','production_schedule_slots',
    'inventory_lots','inventory_transactions','inventory_reservations','material_plan_runs','material_plan_requirements'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.get_current_user_role() IN (''Administrator'',''Production Manager'',''Production Operator'',''Read Only User''))',
      'sleepee_v18_' || t || '_select', t
    );
  END LOOP;
END $$;

-- Sensitive supplier, purchase, cost and scenario data is Admin/Production Manager only.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'raw_material_alternatives','suppliers','supplier_materials','purchase_requisitions','purchase_requisition_lines',
    'purchase_orders','purchase_order_lines','goods_receipts','goods_receipt_lines','material_cost_rates','machine_cost_rates',
    'labor_cost_rates','planning_scenarios','planning_scenario_lines','planning_scenario_machine_loads','planning_scenario_costs'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.get_current_user_role() IN (''Administrator'',''Production Manager''))',
      'sleepee_v18_' || t || '_select', t
    );
  END LOOP;
END $$;

-- Editable master/engineering/planning tables: Admin and Production Manager only.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'raw_materials','raw_material_alternatives','warehouses','warehouse_locations','suppliers','supplier_materials',
    'factory_machines','machine_capabilities','machine_capacity_rates','machine_calendar_shifts','machine_downtime_windows',
    'product_design_versions','product_design_assets','product_design_layers','routing_step_machine_options','production_versions',
    'production_plans','production_plan_lines','production_schedule_slots','inventory_lots','inventory_reservations',
    'material_plan_runs','material_plan_requirements','purchase_requisitions','purchase_requisition_lines','purchase_orders','purchase_order_lines',
    'goods_receipts','goods_receipt_lines','material_cost_rates','machine_cost_rates','labor_cost_rates','planning_scenarios',
    'planning_scenario_lines','planning_scenario_machine_loads','planning_scenario_costs'
  ] LOOP
    EXECUTE format(
      'GRANT INSERT, UPDATE, DELETE ON public.%I TO authenticated', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.get_current_user_role() IN (''Administrator'',''Production Manager'')) WITH CHECK (public.get_current_user_role() IN (''Administrator'',''Production Manager''))',
      'sleepee_v18_' || t || '_manage', t
    );
  END LOOP;
END $$;

-- Inventory ledger is append-only: managers may insert; no UPDATE/DELETE grant or policy.
GRANT INSERT ON public.inventory_transactions TO authenticated;
CREATE POLICY sleepee_v18_inventory_transactions_insert ON public.inventory_transactions
FOR INSERT TO authenticated
WITH CHECK (public.get_current_user_role() IN ('Administrator','Production Manager'));

-- Private assets can only be accessed by Administrator/Production Manager and only under a real design-version folder.
CREATE POLICY sleepee_v18_product_design_objects_select ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'product-designs'
  AND public.get_current_user_role() IN ('Administrator','Production Manager')
  AND EXISTS (
    SELECT 1 FROM public.product_design_versions dv
    WHERE dv.id::text = (storage.foldername(name))[1]
  )
);
CREATE POLICY sleepee_v18_product_design_objects_insert ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'product-designs'
  AND public.get_current_user_role() IN ('Administrator','Production Manager')
  AND EXISTS (
    SELECT 1 FROM public.product_design_versions dv
    WHERE dv.id::text = (storage.foldername(name))[1]
  )
);
CREATE POLICY sleepee_v18_product_design_objects_update ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'product-designs'
  AND public.get_current_user_role() IN ('Administrator','Production Manager')
  AND EXISTS (SELECT 1 FROM public.product_design_versions dv WHERE dv.id::text = (storage.foldername(name))[1])
)
WITH CHECK (
  bucket_id = 'product-designs'
  AND public.get_current_user_role() IN ('Administrator','Production Manager')
  AND EXISTS (SELECT 1 FROM public.product_design_versions dv WHERE dv.id::text = (storage.foldername(name))[1])
);
CREATE POLICY sleepee_v18_product_design_objects_delete ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'product-designs'
  AND public.get_current_user_role() IN ('Administrator','Production Manager')
  AND EXISTS (SELECT 1 FROM public.product_design_versions dv WHERE dv.id::text = (storage.foldername(name))[1])
);

-- Grant authenticated read access to new views; underlying table RLS is evaluated as invoker.
GRANT SELECT ON public.vw_inventory_position TO authenticated;
GRANT SELECT ON public.vw_purchase_open_supply TO authenticated;
GRANT SELECT ON public.vw_production_batch_progress TO authenticated;
GRANT SELECT ON public.vw_production_plan_line_progress TO authenticated;

COMMIT;

-- ==========================================================================
-- END REVIEW_ONLY. The migration is additive but must be tested on a staging
-- copy, reviewed for RLS and workflow RPC contracts, then explicitly approved.
-- ==========================================================================
