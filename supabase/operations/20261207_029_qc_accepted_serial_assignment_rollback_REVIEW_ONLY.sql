-- REVIEW_ONLY rollback. Destructive: removes QC-to-serial assignment history. Owner approval and backup required.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v32_assign_qc_accepted_serials(uuid,uuid[]);
DROP TABLE IF EXISTS public.production_qc_good_output_serials;
DROP FUNCTION IF EXISTS public.sleepee_v32_reject_qc_serial_mutation();
COMMIT;
