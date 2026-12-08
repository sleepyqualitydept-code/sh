-- Sleepee v1.11.4 candidate: constrain the private service evidence bucket.
-- REVIEW_ONLY: run preflight, confirm existing bucket settings, then apply only on Staging.
begin;
do $$
declare v_bucket record;
begin
  select id, public, file_size_limit, allowed_mime_types into v_bucket
  from storage.buckets where id='service' for update;
  if not found then raise exception 'SLEEPEE_019_PREFLIGHT_FAILED: service bucket missing'; end if;
  if v_bucket.public is distinct from false then raise exception 'SLEEPEE_019_PREFLIGHT_FAILED: service bucket must remain private'; end if;
  if v_bucket.file_size_limit is not null and v_bucket.file_size_limit <> 15728640 then
    raise exception 'SLEEPEE_019_PREFLIGHT_FAILED: existing size limit differs; preserve and review manually';
  end if;
  if v_bucket.allowed_mime_types is not null and v_bucket.allowed_mime_types <> array['application/pdf','image/jpeg','image/png','image/webp']::text[] then
    raise exception 'SLEEPEE_019_PREFLIGHT_FAILED: existing MIME allowlist differs; preserve and review manually';
  end if;
end $$;
update storage.buckets
set file_size_limit=15728640,
    allowed_mime_types=array['application/pdf','image/jpeg','image/png','image/webp']::text[]
where id='service' and public=false;
commit;
-- END REVIEW_ONLY. No objects or metadata are deleted or rewritten.
