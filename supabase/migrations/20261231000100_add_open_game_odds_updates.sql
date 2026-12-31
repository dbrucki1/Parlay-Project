create or replace function public.update_open_game_picks(
    p_parlay_id uuid,
    p_pick_odds jsonb,
    p_lock_pick_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    caller_id uuid := auth.uid();
    game public.parlays;
    pick_to_lock public.picks;
    change record;
begin
    if caller_id is null or not exists (select 1 from public.profiles where id = caller_id) then
        raise exception 'Only group members can update odds or lock picks.' using errcode = '42501';
    end if;
    if jsonb_typeof(p_pick_odds) is distinct from 'array' then
        raise exception 'Enter valid leg odds.' using errcode = '22023';
    end if;

    if p_parlay_id is null and p_lock_pick_id is not null then
        select p.parlay_id into p_parlay_id from public.picks p where p.id = p_lock_pick_id;
    end if;
    -- Odds edits and pick locks for a game take the same lock.
    select * into game from public.parlays where id = p_parlay_id for update;
    if not found then
        raise exception 'This game could not be found.';
    end if;

    if p_lock_pick_id is not null then
        select * into pick_to_lock from public.picks where id = p_lock_pick_id and parlay_id = game.id;
        if not found then
            raise exception 'This pick could not be found.';
        end if;
        if caller_id <> pick_to_lock.user_id and caller_id is distinct from game.created_by then
            raise exception 'Only the picker or game creator can lock this pick.' using errcode = '42501';
        end if;
        if pick_to_lock.is_locked and jsonb_array_length(p_pick_odds) = 0 then
            return null;
        end if;
    end if;

    if game.status <> 'open' then
        raise exception 'This game is no longer open.';
    end if;

    for change in
        select * from jsonb_to_recordset(p_pick_odds) as entry(pick_id uuid, odds integer, previous_odds integer)
        order by pick_id
    loop
        if change.odds is null or change.odds between -99 and 99 then
            raise exception 'Enter American odds of -100 or lower, or +100 or higher.' using errcode = '22023';
        end if;
        update public.picks p
        set odds = change.odds
        where p.id = change.pick_id and p.parlay_id = game.id
          and p.odds in (change.previous_odds, change.odds);
        if not found then
            raise exception 'The picks or odds changed. Reopen the editor to review the latest odds.' using errcode = '40001';
        end if;
    end loop;

    if p_lock_pick_id is null then
        return null;
    end if;
    update public.picks set is_locked = true where id = p_lock_pick_id and not is_locked;

    if not exists (
        select 1 from public.profiles profile
        where not exists (
            select 1 from public.picks p
            where p.parlay_id = game.id and p.user_id = profile.id and p.is_locked
        )
    ) then
        update public.parlays set status = 'locked' where id = game.id;
        return game.id;
    end if;
    return null;
end;
$$;

revoke all on function public.update_open_game_picks(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.update_open_game_picks(uuid, jsonb, uuid) to authenticated;
