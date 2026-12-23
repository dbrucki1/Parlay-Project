# NFL schedule sync

The sync reads the full nflverse schedule and evaluates games with future kickoffs in the current NFL season. A game qualifies when no other NFL kickoff is within three hours. This approximates scheduled viewing windows and groups 4:05 and 4:25 kickoffs together. The feed supplies kickoff times rather than broadcast names, so two regular-season Monday games with Eastern kickoffs at or after 7 p.m. qualify as a doubleheader when they overlap each other. Playoff games go through the standalone check once both teams and the kickoff are known. Week 18 waits for a complete slate with dates assigned across multiple days, because the feed can publish the same default Sunday time for every game.

Games are matched by nflverse ID. The first sync also looks for existing team pairs within four days of the feed's date, including nicknames and team abbreviations, to find manual additions and games from the bundled schedule. Multiple matches are reported for review. A bundled game qualifies for automatic management when its original date, seed notes, and original or missing kickoff still match.

Future schedule-managed games with no picks can be moved or hidden when flexed out. Hidden games stay in the database and can reappear if they qualify again. Moving the game to Current takes it out of automatic rescheduling, and the participant who opens an imported game becomes its creator if it has none. Manual additions and kickoff edits stay under participant control. Schedule changes on those games, or on games that already have picks, appear as a notice on their cards. Deleting a synced game records its feed ID so a later flex does not re-add it.

## Preview and activation

1. Apply [the schedule migration](../supabase/migrations/20261221000100_add_nfl_schedule_sync.sql), then deploy the app with its existing Supabase server credential and `CRON_SECRET`. Leave `NFL_SCHEDULE_SYNC_ENABLED` unset to keep the bundled dashboard seed during the preview.
2. Send `GET /api/cron/nfl-schedule` with `Authorization: Bearer <CRON_SECRET>`. This previews changes. `POST /api/cron/nfl-schedule?dryRun=true` is also a preview.
3. Review `changes`. `keep` means an existing game matched. `wait` means the fixture needs confirmation. Other actions include `add`, `move`, `link`, `hide`, `restore`, `review`, and `dismissed`. Check that the December 25–26 games already entered appear as matches, or as review entries if their kickoff differs from the feed.
4. Set `NFL_SCHEDULE_SYNC_ENABLED=true` and redeploy to replace the bundled dashboard seed with the sync. Send an authenticated `POST /api/cron/nfl-schedule` to apply the plan, then repeat the preview to check the result. A run can apply fewer writes than it planned when a dashboard edit or another sync wins a race. The next run reads fresh data.
5. Create the two Vault secrets listed in [the cron setup](../supabase/setup-nfl-schedule-cron.sql) and run that SQL to refresh every two hours. Check the responses in `net._http_response`.

To pause automatic changes, set `NFL_SCHEDULE_SYNC_ENABLED=false` and redeploy. This keeps previews available and pauses the bundled seeder too. The scheduled job can also be removed with `select cron.unschedule('nfl-schedule-every-two-hours');`.

The [nflverse schedule documentation](https://nflreadr.nflverse.com/reference/load_schedules.html) and its [published schedule status](https://status.nflverse.com/#releases) describe the feed and its updates.

## Open the week's games for picks

The promotion job runs at noon Eastern every day. The first run on Tuesday opens visible Upcoming Games scheduled through Monday night. Daily runs open any new games added to that slate before kickoff. A game with no kickoff time can open on a day before its game date. **Move to current** is also available to open a game early. An imported game opened by the job has no participant creator, and each participant can enter their own picks.

Apply the [promotion migration](../supabase/migrations/20261223000100_add_current_week_game_promotion.sql) in Supabase. Run this query to preview the games eligible for promotion at the time of the query.

```sql
select * from public.promote_current_week_games();
```

Run the [promotion cron setup](../supabase/setup-current-week-game-promotion-cron.sql) in the SQL Editor to activate the job. Check `promote-current-nfl-games-daily` in Supabase Cron. On a UTC scheduler, the job checks both possible noon Eastern hours and promotes games only at local noon. To pause it, disable the job in Supabase Cron.
