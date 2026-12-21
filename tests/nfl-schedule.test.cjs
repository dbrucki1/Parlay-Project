const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadTs } = require("./load-ts.cjs");
const { parseNflSchedule, nflScheduleWindows } = loadTs("lib/nfl-schedule.ts");
const { planNflSchedule, scheduleSeason } = loadTs("lib/nfl-schedule-sync.ts");

const header = "game_id,season,game_type,week,gameday,weekday,gametime,away_team,away_score,home_team,stadium";
const now = new Date("2026-12-21T12:00:00Z");

function fixtures(rows, season = 2026) {
    return parseNflSchedule([header, ...rows.map(([week, date, time, away, home, stage = "REG"]) => [
        [season, week, away, home].join("_"), season, stage, week, date, "", time, away, "", home, '"Stadium, Inc"'
    ].join(","))].join("\r\n"), season);
}

function row(id, title, date, properties = {}) {
    return {
        id, title, game_date: date, starts_at: null, status: "upcoming", notes: null,
        schedule_game_id: null, schedule_hidden: false, schedule_notice: null,
        schedule_kickoff_override: false, picks: [], ...properties
    };
}

test("standalone games include international, holiday, Saturday, and playoff kickoffs", () => {
    const slate = fixtures([
        [16, "2026-12-25", "13:00", "GB", "CHI"],
        [16, "2026-12-25", "16:30", "BUF", "DEN"],
        [16, "2026-12-25", "20:15", "LA", "SEA"],
        [16, "2026-12-26", "16:30", "CLE", "LV"],
        [16, "2026-12-26", "20:00", "DET", "MIN"],
        [16, "2026-12-27", "09:30", "PIT", "NO"],
        [16, "2026-12-27", "13:00", "NYG", "DAL"],
        [16, "2026-12-27", "13:00", "CIN", "MIA"],
        [16, "2026-12-27", "16:05", "WAS", "JAX"],
        [16, "2026-12-27", "16:25", "BAL", "NE"],
        [19, "2027-01-16", "20:15", "SF", "PHI", "WC"],
        [20, "2027-01-23", "20:00", "TBD", "KC", "DIV"],
        [21, "2027-01-31", "", "NYJ", "LAC", "CON"]
    ]);
    const plan = planNflSchedule(slate, [], [], now);
    assert.deepEqual(plan.inserts.map(game => game.title), [
        "GB vs CHI", "BUF vs DEN", "LAR vs SEA", "CLE vs LV", "DET vs MIN", "PIT vs NO", "SF vs PHI"
    ]);
    assert.equal(plan.inserts.at(-1).stage, "wild_card");
    assert.equal(plan.inserts[2].starts_at, "2026-12-26T01:15:00.000Z");
    assert.equal(scheduleSeason(new Date("2027-02-14T23:00:00Z")), 2026);
    assert.throws(() => parseNflSchedule("unrecognized", 2026), /schedule columns/);
});

test("overlapping regular-season Monday night doubleheader games both qualify", () => {
    const slate = fixtures([
        [6, "2025-10-13", "19:00", "BUF", "ATL"],
        [6, "2025-10-13", "20:15", "CHI", "WAS"]
    ], 2025);
    const games = nflScheduleWindows(slate, new Date("2025-10-12"));
    assert.deepEqual(games.map(entry => entry.reason), ["monday_doubleheader", "monday_doubleheader"]);
    assert.deepEqual(games.map(entry => entry.eligible), [true, true]);
});

test("Week 18 waits for assignment even when the feed has default kickoff times", () => {
    const teams = "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LA LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS".split(" ");
    const slate = Array.from({ length: 16 }, (_, i) => [18, "2027-01-10", "13:00", teams[i], teams[16 + i]]);
    assert.ok(nflScheduleWindows(fixtures(slate), now).every(entry => entry.reason === "awaiting_confirmation"));
    slate[0][1] = "2027-01-09";
    slate[0][2] = "16:30";
    slate[1][2] = "20:20";
    const candidates = nflScheduleWindows(fixtures(slate), now).filter(entry => entry.eligible);
    assert.deepEqual(candidates.map(entry => entry.game.title), ["ARI vs LAC", "ATL vs LAR"]);
});

test("sync reuses legacy games, respects Christmas additions and dismissals, and flags protected rows", () => {
    const slate = fixtures([
        [16, "2026-12-25", "13:00", "GB", "CHI"],
        [16, "2026-12-26", "17:00", "DAL", "NYG"],
        [17, "2027-01-02", "20:00", "PHI", "SF"],
        [17, "2027-01-03", "13:00", "WAS", "JAX"],
        [17, "2027-01-03", "13:00", "KC", "LAC"],
        [17, "2027-01-04", "20:15", "HOU", "GB"],
        [17, "2027-01-07", "20:15", "CLE", "LV"]
    ]);
    const rows = [
        row("christmas", "Chicago Bears vs Green Bay Packers", "2026-12-25", { starts_at: slate[0].startsAt }),
        row("saturday", "NYG vs DAL", "2026-12-26", { starts_at: slate[1].startsAt }),
        row("legacy", "Eagles at 49ers", "2027-01-03", {
            starts_at: "2027-01-04T01:20:00Z", notes: "SNF * WEEK 17"
        }),
        row("flex-out", "WAS vs JAX", "2027-01-03", {
            schedule_game_id: slate[3].id, starts_at: "2027-01-04T01:20:00Z"
        }),
        row("active", "KC vs LAC", "2027-01-03", {
            schedule_game_id: slate[4].id, status: "open", starts_at: "2027-01-04T01:20:00Z", picks: [{ id: "pick" }]
        }),
        row("override", "HOU vs GB", "2027-01-04", {
            schedule_game_id: slate[5].id, schedule_kickoff_override: true, starts_at: "2027-01-05T01:30:00Z"
        })
    ];
    const dismissals = [{ game_date: "2027-01-01", title: "CLE vs LV", schedule_game_id: slate[6].id }];
    const plan = planNflSchedule(slate, rows, dismissals, now);
    assert.deepEqual(plan.inserts, []);
    assert.deepEqual(plan.preview.map(entry => entry.action), ["keep", "keep", "move", "hide", "review", "review", "dismissed"]);
    assert.equal(plan.updates.find(item => item.before.id === "legacy").set.game_date, "2027-01-02");
    assert.equal(plan.updates.find(item => item.before.id === "flex-out").set.schedule_hidden, true);
    for (const id of ["active", "override"]) {
        const { set } = plan.updates.find(item => item.before.id === id);
        assert.equal(set.starts_at, undefined);
        assert.equal(set.schedule_hidden, false);
        assert.match(set.schedule_notice, /NFL kickoff/);
    }
    const updatedRows = rows.map(row => ({ ...row, ...plan.updates.find(item => item.before.id === row.id)?.set }));
    const rerun = planNflSchedule(slate, updatedRows, dismissals, now);
    assert.equal(rerun.updates.length, 0);
    assert.equal(planNflSchedule(slate.filter(game => game.id !== slate[4].id), updatedRows, dismissals, now)
        .updates.find(item => item.before.id === "flex-out").set.schedule_hidden, false);
});

test("the schedule endpoint previews without writes and requires a secret for live updates", async t => {
    t.mock.method(console, "error", () => {});
    const previousSecret = process.env.CRON_SECRET;
    const previousEnabled = process.env.NFL_SCHEDULE_SYNC_ENABLED;
    t.after(() => {
        if (previousSecret === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = previousSecret;
        if (previousEnabled === undefined) delete process.env.NFL_SCHEDULE_SYNC_ENABLED;
        else process.env.NFL_SCHEDULE_SYNC_ENABLED = previousEnabled;
    });
    process.env.CRON_SECRET = "schedule-test";
    process.env.NFL_SCHEDULE_SYNC_ENABLED = "false";
    const writes = [];
    const reads = [];
    const route = loadTs("app/api/cron/nfl-schedule/route.ts", {
        "@/lib/nfl-schedule": { loadNflSchedule: async () => [] },
        "@/lib/nfl-schedule-sync": {
            scheduleSeason: () => 2026,
            planNflSchedule: () => ({ inserts: [{ title: "BUF vs KC" }], updates: [], preview: [{ action: "add" }] })
        },
        "@/lib/supabase-admin": { getSupabaseAdminClient: () => ({
            from(table) {
                reads.push(table);
                return {
                    select() { return this; },
                    gte() { return this; }, lt() { return this; }, order() { return this; },
                    range: async () => ({ error: null, data: [] })
                };
            },
            rpc: async (name, args) => {
                writes.push({ name, args });
                return { error: null, data: 1 };
            }
        }) },
        "next/cache": { revalidatePath() {} }
    });
    const url = "https://test/api/cron/nfl-schedule";
    const request = (method, suffix = "") => new Request(url + suffix, {
        method, headers: { Authorization: "Bearer schedule-test" }
    });
    assert.equal((await route.GET(new Request(url))).status, 401);
    assert.deepEqual(await (await route.POST(request("POST"))).json(), { enabled: false });
    assert.deepEqual(reads, []);
    assert.deepEqual(await (await route.GET(request("GET"))).json(), {
        season: 2026, dryRun: true, planned: 1, applied: 0, changes: [{ action: "add" }]
    });
    assert.equal((await (await route.POST(request("POST", "?dryRun=true"))).json()).dryRun, true);
    assert.deepEqual(writes, []);
    process.env.NFL_SCHEDULE_SYNC_ENABLED = "true";
    assert.equal((await (await route.POST(request("POST"))).json()).applied, 1);
    assert.deepEqual(writes, [{ name: "apply_nfl_schedule_changes", args: { p_inserts: [{ title: "BUF vs KC" }], p_updates: [] } }]);
});

test("participants can move a reviewed kickoff across dates and keep manual control of it", async () => {
    const writes = [];
    const { updateGameStartTime } = loadTs("app/actions/games.ts", {
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user: { id: "participant" } } }) },
            from(table) {
                assert.equal(table, "parlays");
                return {
                    select() { return this; },
                    eq() { return this; },
                    neq() { return this; },
                    single: async () => ({ data: { game_date: "2027-01-03", status: "open" } }),
                    update(values) { writes.push(values); return this; },
                    then(resolve) { return Promise.resolve({ data: [{ id: "parlay" }] }).then(resolve); }
                };
            }
        }) },
        "next/cache": { revalidatePath() {} }
    });
    const data = new FormData();
    for (const [name, value] of Object.entries({ id: "parlay", gameDate: "2027-01-02", gameTime: "20:00" })) {
        data.set(name, value);
    }
    await updateGameStartTime(data);
    assert.deepEqual(writes, [{ game_date: "2027-01-02", starts_at: "2027-01-03T01:00:00.000Z", schedule_kickoff_override: true }]);
});

test("game actions and reminder reads work against a database without the schedule columns", async () => {
    const { createClient } = require("@supabase/supabase-js");
    const game = { id: "game", title: "JAX vs DAL", game_date: "2026-12-27", starts_at: "2026-12-28T01:20:00Z",
        status: "upcoming", picks: [] };
    const writes = [];
    const db = createClient("https://example.test", "test-key", {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { async fetch(input, options) {
            const url = new URL(input);
            const selection = url.searchParams.get("select") ?? "";
            const body = options.body ? JSON.parse(options.body) : null;
            if (body?.schedule_kickoff_override) {
                return Response.json({ code: "PGRST204", message: "Could not find the 'schedule_kickoff_override' column" }, { status: 400 });
            }
            const missing = selection.match(/schedule_game_id|schedule_hidden/)?.[0] ??
                (url.searchParams.has("schedule_hidden") ? "schedule_hidden" : null);
            if (missing) return Response.json({ code: "42703", message: "column parlays." + missing + " does not exist" }, { status: 400 });
            if (options.method === "GET") {
                const accept = new Headers(options.headers).get("accept");
                return Response.json(accept?.includes("vnd.pgrst.object") ? game : [game]);
            }
            writes.push({ method: options.method, table: url.pathname.split("/").at(-1), body });
            return selection ? Response.json([{ id: game.id }]) : new Response(null, { status: 204 });
        } }
    });
    db.auth.getUser = async () => ({ data: { user: { id: "participant" } } });
    const mocks = {
        "@/lib/supabase-server": { getSupabaseServerClient: async () => db },
        "@/lib/supabase-admin": { getSupabaseAdminClient: () => db },
        "next/cache": { revalidatePath() {} },
        "server-only": {}
    };
    const { updateGameStartTime } = loadTs("app/actions/games.ts", mocks);
    const { promoteGame, deleteGame } = loadTs("app/actions/parlays.ts", mocks);
    const reminders = loadTs("lib/pick-reminder-store.ts", mocks).createReminderStore();
    assert.deepEqual(await reminders.games(new Date("2026-12-27T12:00:00Z")), [game]);
    assert.deepEqual(await reminders.currentGame(game.id), game);
    const data = new FormData();
    data.set("id", game.id);
    data.set("gameTime", "20:30");
    await updateGameStartTime(data);
    await promoteGame(data);
    await deleteGame(data);
    assert.deepEqual(writes.slice(0, 2), [
        { method: "PATCH", table: "parlays", body: { game_date: game.game_date, starts_at: "2026-12-28T01:30:00.000Z" } },
        { method: "PATCH", table: "parlays", body: { status: "open" } }
    ]);
    assert.equal(writes[2].table, "dismissed_games");
    assert.equal(writes[2].body.title, game.title);
    assert.equal(writes[2].body.schedule_game_id, undefined);
    assert.deepEqual(writes[3], { method: "DELETE", table: "parlays", body: null });
});
