-- 2026-12-05: the Google Sheet is optional, and the "sheet and app don't match" warning is gone for good
-- (it was also stale on a mess that had disconnected its sheet).
alter table public.messes drop column sheet_check;
