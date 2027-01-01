-- Apply the whole file in Supabase. The last query reports the historical changes.
-- Names with a different spelling or a missing suffix are mapped only when reviewed.

create or replace function public.pick_player_name_key(p_name text)
returns text language sql immutable strict set search_path = '' as $$
    select regexp_replace(
        lower(btrim(regexp_replace(
            replace(translate(p_name, chr(8216) || chr(8217) || chr(160), chr(39) || chr(39) || ' '), '.', ''),
            '[[:space:]]+', ' ', 'g'
        ))),
        '^([a-z]) ([a-z]) ', '\1\2 '
    );
$$;

create or replace function public.canonical_pick_player_name(p_name text)
returns text language sql stable strict security invoker set search_path = '' as $$
    with lookup as (select public.pick_player_name_key(p_name) as name_key)
    select nullif(btrim(regexp_replace(
        translate(coalesce(
            case
                when name_key = 'cj stroud' then 'C.J. Stroud'
                when name_key = 'jk dobbins' then 'J.K. Dobbins'
                when name_key = 'jj mccarthy' then 'J.J. McCarthy'
                when name_key in ('tj hockenson', 'tj hockinson') then 'T.J. Hockenson'
                when name_key in ('d''andre swift', 'd''andrew swift', 'deandre swift') then 'D''Andre Swift'
                when name_key in ('chris godwin', 'chris godwin jr') then 'Chris Godwin Jr.'
                when name_key = 'demario douglas' then 'DeMario Douglas'
                when name_key in ('jacory croskey-merritt', 'jacory crosky-merrit') then 'Jacory Croskey-Merritt'
                when name_key in ('jaxson dart', 'jackson dart') then 'Jaxson Dart'
                when name_key in ('jakobi meyers', 'jacobi meyers') then 'Jakobi Meyers'
                when name_key in ('saquon barkley', 'saquan barkley') then 'Saquon Barkley'
                when name_key in ('stefon diggs', 'steffon diggs') then 'Stefon Diggs'
                when name_key in ('kenneth walker', 'kenneth walker iii') then 'Kenneth Walker III'
                when name_key in ('michael penix', 'michael penix jr') then 'Michael Penix Jr.'
                when name_key = 'marvin harrison jr' then 'Marvin Harrison Jr.'
            end,
            (
                select p.player_name
                from public.picks p
                where p.player_name is not null and public.pick_player_name_key(p.player_name) = lookup.name_key
                order by p.created_at, p.id
                limit 1
            ),
            p_name
        ), chr(8216) || chr(8217) || chr(160), chr(39) || chr(39) || ' '),
        '[[:space:]]+', ' ', 'g'
    )), '')
    from lookup;
$$;

create or replace function public.standardize_pick_player_name()
returns trigger language plpgsql set search_path = '' as $$
begin
    new.player_name := public.canonical_pick_player_name(new.player_name);
    return new;
end;
$$;

create or replace trigger standardize_pick_player_name
before insert or update of player_name on public.picks
for each row execute function public.standardize_pick_player_name();

revoke all on function public.pick_player_name_key(text), public.canonical_pick_player_name(text),
    public.standardize_pick_player_name() from public, anon, authenticated;
grant execute on function public.pick_player_name_key(text), public.canonical_pick_player_name(text)
    to authenticated, service_role;

with evans_pick as (
    select p.id
    from public.picks p
    join public.parlays g on g.id = p.parlay_id
    join public.profiles u on u.id = p.user_id
    where g.game_date = date '2026-10-19'
      and lower(btrim(u.display_name)) = 'justin'
      and p.team_name = 'SF' and p.bet_type = 'receiving_yards' and p.odds = -131
      and public.pick_player_name_key(p.player_name) = 'tbd'
), names as materialized (
    select p.id, p.player_name as previous_name,
           case when p.id = (select id from evans_pick where (select count(*) from evans_pick) = 1)
               then 'Mike Evans' else public.canonical_pick_player_name(p.player_name) end as canonical_name
    from public.picks p
    where p.player_name is not null
), changed as (
    update public.picks p
    set player_name = names.canonical_name
    from names
    where p.id = names.id
      and p.player_name = names.previous_name
      and p.player_name is distinct from names.canonical_name
    returning names.previous_name, p.player_name as canonical_name
)
select previous_name, canonical_name, count(*) as picks_updated
from changed
group by previous_name, canonical_name
order by canonical_name, previous_name;
