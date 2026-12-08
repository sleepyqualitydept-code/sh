-- REVIEW ONLY. Function-only rollback; preserves immutable posting and output ledgers.
DROP FUNCTION IF EXISTS public.sleepee_v31_post_qc_accepted_good_output(uuid);
