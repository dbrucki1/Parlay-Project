-- Apply the schedule migration and deploy the endpoint before scheduling.
-- Enable pg_cron and pg_net and create Vault secrets nfl_schedule_url
-- (the full /api/cron/nfl-schedule URL) and nfl_schedule_cron_secret (CRON_SECRET).

do $$
begin
    if not exists (select 1 from vault.decrypted_secrets where name = 'nfl_schedule_url')
        or not exists (select 1 from vault.decrypted_secrets where name = 'nfl_schedule_cron_secret')
    then
        raise exception 'Create nfl_schedule_url and nfl_schedule_cron_secret in Vault first';
    end if;
end $$;

select cron.schedule(
    'nfl-schedule-every-two-hours',
    '15 */2 * * *',
    $job$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'nfl_schedule_url'),
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'nfl_schedule_cron_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
    );
    $job$
);
