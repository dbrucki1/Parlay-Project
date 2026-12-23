create or replace function public.promote_current_week_games(
    p_apply boolean default false,
    p_as_of timestamptz default statement_timestamp()
)
returns table (id uuid, title text, game_date date, starts_at timestamptz)
language plpgsql security invoker set search_path = '' as $$
declare
    eastern_date date := (p_as_of at time zone 'America/New_York')::date;
    -- Shift Postgres's Monday week start by a day to get the NFL slate.
    week_start date := date_trunc('week', eastern_date::timestamp - interval '1 day')::date + 1;
begin
    if p_apply then
        -- Coordinate with apply_nfl_schedule_changes when a game is being flexed.
        perform pg_advisory_xact_lock(64216, 17);
    end if;

    return query
    with eligible as (
        select p.id, p.title, p.game_date, p.starts_at
        from public.parlays p
        where p.status = 'upcoming'
          and not p.schedule_hidden
          and p.game_date >= eastern_date
          and p.game_date < week_start + 7
          and (p.starts_at > p_as_of or (p.starts_at is null and p.game_date > eastern_date))
    ), promoted as (
        update public.parlays p
        set status = 'open'
        from eligible e
        where p_apply and p.id = e.id
          and p.status = 'upcoming' and not p.schedule_hidden
          and p.game_date = e.game_date and p.starts_at is not distinct from e.starts_at
        returning p.id, p.title, p.game_date, p.starts_at
    )
    select games.id, games.title, games.game_date, games.starts_at
    from (
        select e.* from eligible e where not p_apply
        union all
        select p.* from promoted p
    ) games
    order by games.game_date, games.starts_at, games.id;
end;
$$;

revoke all on function public.promote_current_week_games(boolean, timestamptz) from public, anon, authenticated;
