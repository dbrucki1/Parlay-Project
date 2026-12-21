create table public.bad_beats (
    pick_id uuid primary key references public.picks(id) on delete cascade,
    submitted_by uuid references public.profiles(id) on delete set null,
    explanation text not null check (char_length(explanation) <= 600 and explanation ~ '[^[:space:]]')
);

alter table public.bad_beats enable row level security;
revoke all on table public.bad_beats from anon, authenticated;
grant select on table public.bad_beats to authenticated;
grant insert (pick_id, submitted_by, explanation) on table public.bad_beats to authenticated;

create function public.is_bad_beat_eligible(target_pick_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
    select exists (
        select 1
        from public.picks pick
        join public.parlays game on game.id = pick.parlay_id
        where pick.id = target_pick_id
            and game.status = 'complete'
            and pick.result = 'loss'
            and not exists (
                select 1
                from public.picks other
                where other.parlay_id = pick.parlay_id and other.id <> pick.id and other.result = 'loss'
            )
    );
$$;

revoke all on function public.is_bad_beat_eligible(uuid) from public, anon, authenticated;
grant execute on function public.is_bad_beat_eligible(uuid) to authenticated;

create policy "Participants can read bad beats"
on public.bad_beats for select to authenticated
using (
    exists (select 1 from public.profiles where id = (select auth.uid()))
    and public.is_bad_beat_eligible(pick_id)
);

create policy "Participants can report an eligible bad beat"
on public.bad_beats for insert to authenticated
with check (
    submitted_by = (select auth.uid())
    and exists (select 1 from public.profiles where id = submitted_by)
    and public.is_bad_beat_eligible(pick_id)
);
