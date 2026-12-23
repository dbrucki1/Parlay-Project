-- Apply the current-week game promotion migration first.
-- Supabase Cron uses UTC by default. Noon Eastern falls at 16:00 or 17:00 UTC.
-- Check the local hour before promoting so only the noon run changes games.
select cron.schedule(
    'promote-current-nfl-games-daily',
    case when current_setting('cron.timezone', true) = 'America/New_York'
        then '0 12 * * *' else '0 16,17 * * *' end,
    $job$
    do $promote$
    begin
        if extract(hour from statement_timestamp() at time zone 'America/New_York') = 12 then
            perform public.promote_current_week_games(p_apply := true);
        end if;
    end;
    $promote$;
    $job$
) as job_id;
