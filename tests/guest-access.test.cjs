const { test } = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadTs } = require("./load-ts.cjs");

const blocked = () => { throw new Error("Unexpected write"); };
const uiMocks = {
    "@/app/actions/games": { updateGameStartTime: blocked, createGame: blocked, ensurePrimeTimeGames: blocked },
    "@/app/actions/picks": { savePick: blocked, lockPick: blocked, savePickOdds: blocked },
    "@/app/actions/parlays": { deleteGame: blocked, completeGame: blocked, promoteGame: blocked },
    "@/app/actions/results": { saveGameResults: blocked }
};
const profiles = [{ id: "player", display_name: "Player One" }];
const game = {
    id: "game", title: "BAL vs PIT", game_date: "2026-09-07", starts_at: "2026-09-08T00:15:00Z",
    status: "open", created_by: "player", picks: [
        { id: "pick", user_id: "player", selection: "Over 200 passing yards", odds: 120, is_locked: false }
    ]
};

test("guest game cards show unlocked picks and kickoff without mutation controls", () => {
    const Card = loadTs("components/GameCard.tsx", uiMocks).default;
    for (const status of ["open", "locked"]) {
        const html = renderToStaticMarkup(React.createElement(Card, {
            parlay: { ...game, status }, profiles, currentUserId: null
        }));
        assert.match(html, /Over 200 passing yards/);
        assert.match(html, /Player One/);
        assert.match(html, /8:15 PM EDT/);
        assert.doesNotMatch(html, /<button|<form|<input|Your pick is locked|\(You\)/);
    }
});
test("participant game cards retain editing and pick controls", () => {
    const Card = loadTs("components/GameCard.tsx", uiMocks).default;
    const parlay = { ...game, schedule_notice: "NFL kickoff is 2026-09-07 at 7:00 PM EDT." };
    const group = [...profiles, { id: "teammate", display_name: "Teammate" }];
    const html = renderToStaticMarkup(React.createElement(Card, { parlay, profiles: group, currentUserId: "player" }));
    assert.match(html, /<button/);
    assert.match(html, /Delete BAL vs PIT/);
    assert.match(html, /Edit start time/);
    assert.match(html, /Lock My Pick/);
    assert.match(html, /Edit Leg Odds/);
    assert.match(html, /NFL kickoff is 2026-09-07 at 7:00 PM EDT/);
});
test("the final picker can review leg odds before locking", () => {
    const Card = loadTs("components/GameCard.tsx", uiMocks).default;
    const teammate = { id: "teammate", display_name: "Teammate" };
    const parlay = { ...game, picks: [
        ...game.picks,
        { ...game.picks[0], id: "teammate-pick", user_id: teammate.id, is_locked: true }
    ] };
    const showCard = (currentUserId, status = "open") => renderToStaticMarkup(React.createElement(Card, {
        parlay: { ...parlay, status }, profiles: [...profiles, teammate], currentUserId
    }));
    assert.match(showCard("player"), /Review Odds &amp; Lock/);
    assert.doesNotMatch(showCard("player"), />Lock My Pick</);
    assert.match(showCard(teammate.id), />Edit Leg Odds</);
    assert.doesNotMatch(showCard("player", "locked"), /Review Odds &amp; Lock|Edit Leg Odds/);
});
test("guest dashboard shows current and completed games without mutation controls", async () => {
    let statuses;
    const earlier = {
        ...game, id: "earlier", title: "Earlier kickoff", status: "complete",
        game_date: "2026-12-19", starts_at: "2026-12-19T22:00:00Z"
    };
    const later = { ...earlier, id: "later", title: "Later kickoff", starts_at: "2026-12-19T20:20:00-05:00" };
    const unknown = { ...earlier, id: "unknown", title: "Unknown kickoff", starts_at: null };
    const older = {
        ...earlier, id: "older", title: "Older matchup",
        game_date: "2026-12-18", starts_at: "2026-12-19T01:15:00Z"
    };
    const db = {
        auth: { getUser: async () => ({ data: { user: null } }) },
        from: table => ({
            select(fields) {
                assert.doesNotMatch(fields, /schedule_hidden|schedule_notice/);
                return this;
            },
            in(column, values) { assert.equal(column, "status"); statuses = values; return this; },
            order() {
                return table === "parlays" ? this : Promise.resolve({ data: profiles, error: null });
            },
            overrideTypes() {
                return Promise.resolve({ data: [older, game, unknown, earlier, later], error: null });
            }
        })
    };
    const Page = loadTs("app/dashboard/page.tsx", {
        ...uiMocks, "@/lib/supabase-server": { getSupabaseServerClient: async () => db }
    }).default;
    const html = renderToStaticMarkup(await Page());
    assert.deepEqual(statuses, ["open", "locked", "complete"]);
    assert.match(html, /Completed Games/);
    assert.match(html, /Later kickoff.*Earlier kickoff.*Unknown kickoff.*Older matchup/s);
    assert.match(html, /Over 200 passing yards/);
    assert.doesNotMatch(html, /Upcoming Games|<form|<button/);
});
test("current games show same-day kickoffs earliest first", async () => {
    const christmas = { ...game, game_date: "2026-12-25" };
    const games = [
        { ...christmas, id: "unknown", title: "Kickoff TBD", starts_at: null },
        { ...christmas, id: "late", title: "LAR vs SEA", starts_at: "2026-12-26T01:15:00Z" },
        { ...christmas, id: "early", title: "GB vs CHI", starts_at: "2026-12-25T13:00:00-05:00", status: "locked" },
        { ...christmas, id: "afternoon", title: "BUF vs DEN", starts_at: "2026-12-25T21:30:00Z" }
    ];
    const db = {
        auth: { getUser: async () => ({ data: { user: { id: "player" } } }) },
        from: table => ({
            select() { return this; },
            in() { return this; },
            order() { return table === "parlays" ? this : Promise.resolve({ data: profiles, error: null }); },
            overrideTypes: async () => ({ data: games, error: null })
        })
    };
    const Page = loadTs("app/dashboard/page.tsx", {
        ...uiMocks,
        "@/app/actions/games": { ...uiMocks["@/app/actions/games"], ensurePrimeTimeGames: async () => {} },
        "@/lib/supabase-server": { getSupabaseServerClient: async () => db }
    }).default;
    const html = renderToStaticMarkup(await Page());
    assert.match(html, /Current Games.*GB vs CHI.*BUF vs DEN.*LAR vs SEA.*Kickoff TBD/s);
});
test("Games highlights the nearest multi-game day above Current Games", async () => {
    const christmas = { ...game, game_date: "2026-12-25" };
    const saturday = { ...game, game_date: "2027-01-02", status: "upcoming" };
    const games = [
        { ...christmas, id: "evening", title: "LAR vs SEA", starts_at: "2026-12-26T01:15:00Z" },
        { ...christmas, id: "early", title: "GB vs CHI", starts_at: "2026-12-25T18:00:00Z", status: "complete" },
        { ...christmas, id: "afternoon", title: "BUF vs DEN", starts_at: "2026-12-25T21:30:00Z" },
        { ...saturday, id: "kc", title: "KC vs LAC", starts_at: "2027-01-03T01:00:00Z" },
        { ...saturday, id: "was", title: "WAS vs JAX", starts_at: "2027-01-02T21:30:00Z" },
        { ...saturday, id: "hidden", title: "Hidden game", schedule_hidden: true },
        { ...game, id: "single", game_date: "2027-01-03", starts_at: "2027-01-04T01:20:00Z" }
    ];
    const db = {
        auth: { getUser: async () => ({ data: { user: { id: "player" } } }) },
        from: table => ({
            select() { return this; },
            in() { return this; },
            order() { return table === "parlays" ? this : Promise.resolve({ data: profiles, error: null }); },
            overrideTypes: async () => ({ data: games, error: null })
        })
    };
    let now = new Date("2026-12-26T00:30:00Z");
    const Banner = loadTs("components/MultiGameDayBanner.tsx").default;
    const Page = loadTs("app/dashboard/page.tsx", {
        ...uiMocks,
        "@/app/actions/games": { ...uiMocks["@/app/actions/games"], ensurePrimeTimeGames: async () => {} },
        "@/components/MultiGameDayBanner": { default: props => React.createElement(Banner, { ...props, now }) },
        "@/lib/supabase-server": { getSupabaseServerClient: async () => db }
    }).default;
    const christmasHtml = renderToStaticMarkup(await Page());
    assert.match(christmasHtml, /3 games today.*GB vs CHI.*BUF vs DEN.*LAR vs SEA.*8:15 PM EST.*Current Games/s);
    now = new Date("2026-12-31T15:00:00Z");
    const saturdayHtml = renderToStaticMarkup(await Page());
    assert.match(saturdayHtml, /2 games on Saturday, January 2.*WAS vs JAX.*KC vs LAC.*Current Games/s);
    assert.doesNotMatch(saturdayHtml, /Hidden game/);
    now = new Date("2027-01-03T15:00:00Z");
    assert.doesNotMatch(renderToStaticMarkup(await Page()), /multi-game-day-heading/);
});
test("signed-in dashboard loads before the NFL schedule migration and honors hidden games afterward", async () => {
    let migrated = false;
    const selects = [];
    const games = [
        game,
        { ...game, id: "upcoming", title: "Upcoming matchup", status: "upcoming" },
        { ...game, id: "complete", title: "Completed matchup", status: "complete" }
    ];
    const db = {
        auth: { getUser: async () => ({ data: { user: { id: "player" } } }) },
        from: table => {
            let includesSchedule = false;
            return {
                select(fields) {
                    if (table === "parlays") {
                        includesSchedule = fields.includes("schedule_hidden");
                        selects.push(includesSchedule);
                    }
                    return this;
                },
                in() { return this; },
                order() { return table === "parlays" ? this : Promise.resolve({ data: profiles, error: null }); },
                overrideTypes() {
                    return Promise.resolve(includesSchedule && !migrated
                        ? { data: null, error: { code: "42703", message: "column parlays.schedule_hidden does not exist" } }
                        : { data: migrated ? [...games, {
                            ...games[1], id: "hidden", title: "Hidden matchup", schedule_hidden: true
                        }] : games, error: null });
                }
            };
        }
    };
    const Page = loadTs("app/dashboard/page.tsx", {
        ...uiMocks,
        "@/app/actions/games": { ...uiMocks["@/app/actions/games"], ensurePrimeTimeGames: async () => {} },
        "@/lib/supabase-server": { getSupabaseServerClient: async () => db }
    }).default;
    const html = renderToStaticMarkup(await Page());
    assert.deepEqual(selects, [true, false]);
    assert.match(html, /BAL vs PIT/);
    assert.match(html, /Upcoming matchup/);
    assert.match(html, /Completed matchup/);
    migrated = true;
    const migratedHtml = renderToStaticMarkup(await Page());
    assert.deepEqual(selects, [true, false, true]);
    assert.match(migratedHtml, /Upcoming matchup/);
    assert.doesNotMatch(migratedHtml, /Hidden matchup/);
});
test("guest stats render completed results and profit without a login", async () => {
    const completed = { ...game, total_odds: 600, status: "complete", picks: [
        { ...game.picks[0], team_name: "BAL", result: "win", parlay_killer: false }
    ] };
    const db = {
        auth: { getUser: async () => ({ data: { user: null } }) },
        rpc: async name => {
            assert.equal(name, "get_completed_pick_positions");
            return { data: null, error: { code: "PGRST202" } };
        },
        from: table => ({
            select() { return this; },
            eq(column, value) { assert.equal(column, "status"); assert.equal(value, "complete"); return this; },
            order() { return this; },
            then(resolve) { return Promise.resolve({ data: table === "parlays" ? [completed] : profiles, error: null }).then(resolve); }
        })
    };
    const Page = loadTs("app/stats/page.tsx", { "@/lib/supabase-server": { getSupabaseServerClient: async () => db } }).default;
    const html = renderToStaticMarkup(await Page());
    assert.match(html, /Profit/);
    assert.doesNotMatch(html, /Download CSV/);
    assert.match(html, /\+6.00 units/);
    assert.match(html, /Pick position stats are currently unavailable/);
    assert.match(html, /Player One/);
    const opponentSection = html.slice(html.indexOf(">Win Rate Against Team</h2>"));
    assert.ok(html.indexOf(">Win Rate by Bet Type</h2>") < html.indexOf(">Win Rate Against Team</h2>"));
    assert.match(opponentSection, /Picks by.*Whole group.*Player One/);
    assert.match(opponentSection, /Highlight.*All teams.*>PIT<.*Sort by.*Win percentage.*Total wins.*Alphabetically/);
    assert.doesNotMatch(opponentSection, /Bet includes|>BAL</);
    assert.match(opponentSection, /<table aria-label="Win Rate Against Team".*>PIT<.*100\.0%/);
});
test("recent form and streaks follow same-day kickoff times and ignore later pushes", async () => {
    const completed = { ...game, status: "complete", starts_at: null };
    const [pick] = game.picks;
    const results = [
        { ...completed, id: "newer-push", game_date: "2026-12-21", picks: [{ ...pick, result: "push" }] },
        { ...completed, id: "newer-loss", game_date: "2026-12-20", picks: [{ ...pick, result: "loss" }] },
        {
            ...completed, id: "z-early-loss", game_date: "2026-12-19",
            starts_at: "2026-12-19T22:00:00Z", picks: [{ ...pick, result: "loss" }]
        },
        {
            ...completed, id: "a-late-win", game_date: "2026-12-19",
            starts_at: "2026-12-19T20:20:00-05:00", picks: [{ ...pick, result: "win" }]
        },
        { ...completed, id: "old-win", game_date: "2025-12-01", picks: [{ ...pick, result: "win" }] }
    ];
    const db = {
        auth: { getUser: async () => ({ data: { user: null } }) },
        rpc: async () => ({ data: {}, error: null }),
        from: table => ({
            select(fields) {
                if (table === "parlays") assert.match(fields, /\bstarts_at\b/);
                return this;
            },
            eq() { return this; },
            order() { return this; },
            then(resolve) { return Promise.resolve({ data: table === "parlays" ? results : profiles, error: null }).then(resolve); }
        })
    };
    const Page = loadTs("app/stats/page.tsx", {
        "@/lib/supabase-server": { getSupabaseServerClient: async () => db },
        "@/components/StatsDashboard": { default: () => null }
    }).default;
    const element = await Page();
    const datasets = element.props.datasets;
    for (const period of ["all", "2026"]) {
        const { groupStats, playerStats } = datasets.find(dataset => dataset.value === period);
        for (const { recentForm, biggestWinStreak, biggestLossStreak } of [groupStats, playerStats[0]]) {
            assert.equal(recentForm, "L1");
            assert.equal(biggestWinStreak, 1);
            assert.equal(biggestLossStreak, 1);
        }
    }
    assert.equal(datasets.find(dataset => dataset.value === "2025").groupStats.recentForm, "W1");
});
test("direct mutation actions reject guests before accessing writable data", async () => {
    const db = { auth: { getUser: async () => ({ data: { user: null }, error: null }) }, from: blocked };
    const mocks = {
        "@/lib/supabase-server": { getSupabaseServerClient: async () => db },
        "@/lib/supabase-admin": { getSupabaseAdminClient: blocked },
        "@/lib/game-lock-email": { sendGameLockedEmails: blocked },
        "next/cache": { revalidatePath: blocked }
    };
    const games = loadTs("app/actions/games.ts", mocks);
    const parlays = loadTs("app/actions/parlays.ts", mocks);
    const picks = loadTs("app/actions/picks.ts", mocks);
    const results = loadTs("app/actions/results.ts", mocks);
    const form = new FormData();
    for (const [key, value] of Object.entries({
        id: "game", pickId: "pick", parlayId: "game", title: "BAL vs PIT", gameDate: "2026-09-07", gameTime: "20:15",
        totalOdds: "600", selection: "Over 200 yards", odds: "120", betType: "passing_yards", playerName: "Test Player", teamName: "BAL"
    })) form.set(key, value);
    for (const action of [games.createGame, games.updateGameStartTime, parlays.deleteGame, parlays.promoteGame, parlays.completeGame, picks.lockPick]) {
        await assert.rejects(action(form), /not authenticated/);
    }
    assert.match((await picks.savePick(form)).error, /sign in/i);
    assert.match((await picks.savePickOdds(form)).error, /sign in/i);
    assert.match((await results.saveGameResults(form)).error, /sign in/i);
    await games.ensurePrimeTimeGames();
});
test("proxy permits public games/stats but protects creation routes", async () => {
    const { proxy } = loadTs("proxy.ts", {
        "@supabase/ssr": { createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) },
        "next/server": { NextResponse: { next: () => ({ kind: "next" }), redirect: url => ({ kind: "redirect", url }) } }
    });
    function request(pathname) {
        const nextUrl = new URL("https://example.com" + pathname);
        nextUrl.clone = () => new URL(nextUrl);
        return { nextUrl, cookies: { getAll: () => [] } };
    }
    for (const path of ["/dashboard", "/stats"]) assert.equal((await proxy(request(path))).kind, "next");
    for (const path of ["/picks/new", "/parlays/new"]) {
        const response = await proxy(request(path));
        assert.equal(response.kind, "redirect");
        assert.equal(response.url.pathname, "/login");
    }
});
