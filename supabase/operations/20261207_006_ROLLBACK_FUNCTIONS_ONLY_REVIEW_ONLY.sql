-- REVIEW_ONLY rollback for migration 006 ONLY.
-- This removes three newly introduced function definitions; it does not alter data.
-- Do not run while the application calls these RPCs. Migration 005 is NOT rolled back here.
BEGIN;
REVOKE ALL ON FUNCTION public.sleepee_v18_run_mrp(uuid,text,date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sleepee_v18_post_goods_receipt(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sleepee_v18_release_inventory_reservation(uuid,numeric,text) FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.sleepee_v18_run_mrp(uuid,text,date);
DROP FUNCTION IF EXISTS public.sleepee_v18_post_goods_receipt(uuid);
DROP FUNCTION IF EXISTS public.sleepee_v18_release_inventory_reservation(uuid,numeric,text);
COMMIT;
-- Migration 005 contains business tables and may contain operational data. No DROP CASCADE rollback is supplied.
