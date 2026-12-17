-- Optional: apply only to a dedicated tracker Supabase project.
create table if not exists public.fx_tracker_snapshots (
  source_id text primary key,
  snapshot jsonb not null
);
alter table public.fx_tracker_snapshots enable row level security;
revoke all on public.fx_tracker_snapshots from anon, authenticated;
grant select, insert, update on public.fx_tracker_snapshots to service_role;
