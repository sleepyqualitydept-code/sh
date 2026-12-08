-- Read-only preflight. Capture output before considering migration 019.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets where id='service';
select count(*) as service_object_count
from storage.objects where bucket_id='service';
