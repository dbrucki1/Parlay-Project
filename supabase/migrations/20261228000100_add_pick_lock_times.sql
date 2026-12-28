alter table public.picks add column if not exists locked_at timestamptz;

create or replace function public.record_pick_lock_time()
returns trigger language plpgsql set search_path = '' as $$
begin
    if not new.is_locked then
        new.locked_at := null;
    elsif tg_op = 'UPDATE' and old.is_locked then
        new.locked_at := old.locked_at;
    else
        new.locked_at := clock_timestamp();
    end if;
    return new;
end;
$$;

create or replace trigger record_pick_lock_time
before insert or update of is_locked, locked_at on public.picks
for each row execute function public.record_pick_lock_time();

revoke all on function public.record_pick_lock_time() from public, anon, authenticated;

-- Guests can already read completed picks. Return their positions without exposing lock times.
create or replace function public.get_completed_pick_positions()
returns jsonb language sql stable security definer set search_path = '' as $$
    with pick_times as (
        select p.id, p.parlay_id, p.created_at, p.locked_at
        from public.picks p
        join public.parlays g on g.id = p.parlay_id
        -- January and February still belong to the previous NFL season.
        where g.status = 'complete' and g.game_date >= date '2026-03-01'
    ), game_orders as (
        select parlay_id,
               bool_and(locked_at is not null) as use_lock_order,
               count(distinct created_at) = count(*) as has_entry_order
        from pick_times
        group by parlay_id
    )
    select coalesce(jsonb_object_agg(ranked.id, ranked.position), '{}'::jsonb)
    from (
        select p.id,
               row_number() over (
                   partition by p.parlay_id
                   order by case when g.use_lock_order then p.locked_at else p.created_at end, p.id
               ) as position
        from pick_times p
        join game_orders g on g.parlay_id = p.parlay_id
        where g.use_lock_order or g.has_entry_order
    ) ranked;
$$;

revoke all on function public.get_completed_pick_positions() from public;
grant execute on function public.get_completed_pick_positions() to anon, authenticated;
