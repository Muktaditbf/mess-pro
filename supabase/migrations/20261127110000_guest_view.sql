-- 2026-11-27: guest viewers. A manager can turn on a view code for the mess; anyone with the code (or its link)
-- sees the month read-only, without an account. Only the server sets it (random, 10 characters from 32, no
-- look-alikes such as 0/O or 1/I), so it can't be guessed. Null = guest view off.
alter table public.messes
  add column view_code text unique check (view_code ~ '^[A-HJ-NP-Z2-9]{10}$');
