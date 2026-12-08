-- Read-only verification for proposed migration 019. REVIEW_ONLY.
select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id='service';
-- Expected: public=false, file_size_limit=15728640, MIME allowlist exactly PDF/JPEG/PNG/WebP.
