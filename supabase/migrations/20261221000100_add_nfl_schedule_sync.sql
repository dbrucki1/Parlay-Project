alter table public.parlays
    add column schedule_game_id text unique,
    add column schedule_hidden boolean not null default false,
    add column schedule_notice text,
    add column schedule_kickoff_override boolean not null default false,
    add constraint parlays_hidden_schedule_game_check
        check (not schedule_hidden or (schedule_game_id is not null and status = 'upcoming'));

alter table public.dismissed_games add column schedule_game_id text;

grant insert on public.parlays to service_role;
grant select on public.dismissed_games to service_role;

create function public.assign_nfl_game_creator()
returns trigger language plpgsql set search_path = '' as $$
begin
    new.created_by := auth.uid();
    return new;
end;
$$;

create trigger assign_nfl_game_creator
before update of status on public.parlays
for each row when (
    old.status = 'upcoming' and new.status = 'open'
    and new.schedule_game_id is not null and new.created_by is null
)
execute function public.assign_nfl_game_creator();

create function public.apply_nfl_schedule_changes(p_inserts jsonb, p_updates jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
    item jsonb;
    previous public.parlays;
    current_game public.parlays;
    updated public.parlays;
    applied integer := 0;
begin
    -- Serialize sync writes. The before-state checks account for intervening dashboard edits.
    perform pg_advisory_xact_lock(64216, 17);

    for item in select value from jsonb_array_elements(p_updates) loop
        previous := jsonb_populate_record(null::public.parlays, item->'before');
        select * into current_game from public.parlays where id = previous.id for update;
        if not found or current_game.status = 'complete' or (
            current_game.title, current_game.game_date, current_game.starts_at, current_game.notes,
            current_game.status, current_game.schedule_game_id, current_game.schedule_hidden,
            current_game.schedule_notice, current_game.schedule_kickoff_override
        ) is distinct from (
            previous.title, previous.game_date, previous.starts_at, previous.notes,
            previous.status, previous.schedule_game_id, previous.schedule_hidden,
            previous.schedule_notice, previous.schedule_kickoff_override
        ) then
            continue;
        end if;
        if (item->>'requiresNoPicks')::boolean and (
            current_game.status <> 'upcoming' or exists (
                select 1 from public.picks where parlay_id = current_game.id
            )
        ) then
            continue;
        end if;

        updated := jsonb_populate_record(current_game, item->'set');
        if exists (
            select 1 from public.dismissed_games d
            where d.schedule_game_id = updated.schedule_game_id
               or (d.title = current_game.title and d.game_date = current_game.game_date)
        ) then
            continue;
        end if;
        update public.parlays
        set schedule_game_id = updated.schedule_game_id, game_date = updated.game_date,
            starts_at = updated.starts_at, season = updated.season, week = updated.week,
            stage = updated.stage, primetime_type = updated.primetime_type,
            schedule_hidden = updated.schedule_hidden, schedule_notice = updated.schedule_notice
        where id = current_game.id;
        applied := applied + 1;
    end loop;

    for item in select value from jsonb_array_elements(p_inserts) loop
        updated := jsonb_populate_record(null::public.parlays, item);
        insert into public.parlays (title, game_date, starts_at, status, season, week, stage, primetime_type, schedule_game_id)
        select updated.title, updated.game_date, updated.starts_at, 'upcoming', updated.season, updated.week,
            updated.stage, updated.primetime_type, updated.schedule_game_id
        where not exists (
            select 1 from public.dismissed_games d
            where d.schedule_game_id = updated.schedule_game_id
               or (d.title = updated.title and d.game_date = updated.game_date)
        ) and not exists (
            select 1 from public.parlays p where p.title = updated.title and p.game_date = updated.game_date
        )
        on conflict (schedule_game_id) do nothing;
        if found then applied := applied + 1; end if;
    end loop;

    return applied;
end;
$$;

revoke all on function public.apply_nfl_schedule_changes(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.apply_nfl_schedule_changes(jsonb, jsonb) to service_role;
