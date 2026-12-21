const { test } = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadTs } = require("./load-ts.cjs");

const pickId = "11111111-1111-4111-8111-111111111111";
const profiles = [{ id: "author", display_name: "Alex" }, { id: "bettor", display_name: "Jordan" }];
const game = {
    id: "game", title: "BUF vs MIA", game_date: "2026-12-19", starts_at: "2026-12-19T22:00:00Z",
    status: "complete", picks: [
        { id: pickId, user_id: "bettor", result: "loss", selection: "Over 245.5 passing yards", odds: -110 },
        { id: "winner", user_id: "author", result: "push", selection: "Under 47", odds: -110 }
    ]
};

test("Games offers Bad Beat controls only for a completed parlay's sole loss", async () => {
    const games = [
        game,
        { ...game, id: "locked", status: "locked", picks: [{ ...game.picks[0], id: "locked-loss" }] },
        { ...game, id: "two-losses", picks: [
            { ...game.picks[0], id: "first-loss" }, { ...game.picks[1], id: "second-loss", result: "loss" }
        ] }
    ];
    let reports = { data: [], error: null };
    const db = {
        auth: { getUser: async () => ({ data: { user: { id: "author" } } }) },
        from: table => ({
            select() { return this; },
            in(column, values) {
                if (table !== "bad_beats") return this;
                assert.equal(column, "pick_id");
                assert.deepEqual(values, [pickId]);
                return Promise.resolve(reports);
            },
            order() { return table === "profiles" ? Promise.resolve({ data: profiles }) : this; },
            overrideTypes: () => Promise.resolve({ data: games, error: null })
        })
    };
    const Page = loadTs("app/dashboard/page.tsx", {
        "@/app/actions/games": { ensurePrimeTimeGames: async () => {} },
        "@/app/actions/picks": {}, "@/app/actions/parlays": {}, "@/app/actions/results": {}, "@/app/actions/bad-beats": {},
        "@/lib/supabase-server": { getSupabaseServerClient: async () => db }
    }).default;
    const newReport = renderToStaticMarkup(await Page());
    assert.equal([...newReport.matchAll(/>Bad Beat<\/button>/g)].length, 1);
    assert.match(newReport, /name="pickId" value="11111111-1111-4111-8111-111111111111"/);
    assert.match(newReport, /Why was it a bad beat\?.*<textarea.*>Cancel<\/button>.*>Submit<\/button>/s);

    reports = { data: [{ pick_id: pickId }], error: null };
    const saved = renderToStaticMarkup(await Page());
    assert.match(saved, /\/bad-beats#bad-beat-11111111-1111-4111-8111-111111111111/);
    assert.doesNotMatch(saved, />Bad Beat<\/button>/);

    reports = { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.bad_beats'" } };
    const beforeMigration = renderToStaticMarkup(await Page());
    assert.match(beforeMigration, /Completed Games.*Over 245.5 passing yards/s);
    assert.doesNotMatch(beforeMigration, />Bad Beat<\/button>/);
});

test("submission trims a note, refreshes both pages and handles duplicate and denied entries", async () => {
    const inserts = [];
    const refreshed = [];
    let user = null;
    let error = null;
    const { submitBadBeat } = loadTs("app/actions/bad-beats.ts", {
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user } }) },
            from(table) {
                assert.equal(table, "bad_beats");
                return { insert: async row => { inserts.push(row); return { error }; } };
            }
        }) },
        "next/cache": { revalidatePath: path => refreshed.push(path) }
    });
    const form = new FormData();
    form.set("pickId", pickId);
    form.set("explanation", " A penalty took the touchdown off the board. ");
    assert.match((await submitBadBeat(form)).error, /Sign in/);
    assert.equal(inserts.length, 0);

    user = { id: "author" };
    assert.deepEqual(await submitBadBeat(form), {});
    assert.deepEqual(inserts[0], { pick_id: pickId, submitted_by: "author", explanation: "A penalty took the touchdown off the board." });
    assert.deepEqual(refreshed, ["/dashboard", "/bad-beats"]);
    error = { code: "23505" };
    assert.match((await submitBadBeat(form)).error, /already has/);
    error = { code: "42501" };
    assert.match((await submitBadBeat(form)).error, /sole losing leg/);
    form.set("explanation", "   ");
    assert.match((await submitBadBeat(form)).error, /Enter an explanation/);
    assert.equal(inserts.length, 3);
});

test("Bad Beats follows the completed game order and combines player, team and picker filters", async () => {
    const rows = [
        [game, "earlier", "Josh Allen", "BUF", "bettor", "Jordan"],
        [{ ...game, id: "late", starts_at: "2026-12-19T20:20:00-05:00" }, "evening", "Tua Tagovailoa", "MIA", "author", "Alex"],
        [{ ...game, id: "next", game_date: "2026-12-20", starts_at: null }, "next day", "Josh Allen", "BUF", "author", "Alex"]
    ].map(([parlays, pick_id, player_name, team_name, user_id, display_name]) => ({
        pick_id, explanation: "The game ended just short.", reporter: { display_name: "Alex" },
        picks: { parlays, player_name, team_name, user_id, bettor: { display_name }, bet_type: "passing_yards",
            selection: "Passing yards " + pick_id, odds: -110 }
    }));
    const Page = loadTs("app/bad-beats/page.tsx", {
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user: { id: "bettor" } } }) },
            from(table) {
                assert.equal(table, "bad_beats");
                return {
                    select() { return this; }, order() { return this; }, limit() { return this; },
                    overrideTypes: async () => ({ data: rows, error: null })
                };
            }
        }) }
    }).default;
    const page = await Page();
    const html = renderToStaticMarkup(page);
    assert.match(html, /Passing yards next day.*Passing yards evening.*Passing yards earlier/s);
    assert.match(html, /All players.*All teams.*Picked by/s);
    assert.match(html, /Reported by Alex/);

    const filterValues = ["josh allen", "buf", "bettor"];
    const FilteredList = loadTs("components/BadBeatsList.tsx", {
        react: { useState: () => [filterValues.shift(), () => {}] }
    }).default;
    const entries = page.props.children[1].props.entries;
    const filtered = renderToStaticMarkup(React.createElement(FilteredList, { entries }));
    assert.match(filtered, /Passing yards earlier/);
    assert.doesNotMatch(filtered, /Passing yards (evening|next day)/);
});
