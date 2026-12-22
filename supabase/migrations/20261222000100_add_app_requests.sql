create table public.app_requests (
    id uuid primary key default gen_random_uuid(),
    created_by uuid references public.profiles(id) on delete set null,
    explanation text not null check (char_length(explanation) <= 2000 and explanation ~ '[^[:space:]]'),
    status text not null default 'submitted' check (status in ('submitted', 'approved', 'deployed')),
    created_at timestamptz not null default now(),
    deployed_at timestamptz,
    check ((status = 'deployed') = (deployed_at is not null))
);

alter table public.app_requests enable row level security;
revoke all on table public.app_requests from anon, authenticated;
grant select on table public.app_requests to authenticated;
grant insert (created_by, explanation), update (status) on table public.app_requests to authenticated;

create policy "Group members can read app requests"
on public.app_requests for select to authenticated
using (exists (select 1 from public.profiles where id = (select auth.uid())));

create policy "Group members can submit their own app requests"
on public.app_requests for insert to authenticated
with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.profiles where id = created_by)
);

create policy "Group members can advance app requests"
on public.app_requests for update to authenticated
using (exists (select 1 from public.profiles where id = (select auth.uid())))
with check (exists (select 1 from public.profiles where id = (select auth.uid())));

create function public.record_app_request_status_change()
returns trigger language plpgsql set search_path = '' as $$
begin
    if new.status = old.status or (old.status = 'submitted' and new.status = 'approved') then
        return new;
    end if;
    if old.status = 'approved' and new.status = 'deployed' then
        new.deployed_at := statement_timestamp();
        return new;
    end if;
    raise exception 'App requests progress from Submitted to Approved to Deployed.' using errcode = '23514';
end;
$$;

create trigger record_app_request_status_change
before update of status on public.app_requests
for each row execute function public.record_app_request_status_change();
