const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadTs } = require("./load-ts.cjs");
const pick = { user_id: "private", player_name: "  Josh Allen  ", team_name: "BUF", bet_type: "passing_yards",
    profiles: { display_name: "Kyle", id: "private", email: "private@example.com" },
    selection: "Over 200 yards private", result: "win", odds: -125, parlay_killer: false };
const game = { id: "private", game_date: "2026-01-01", week: 18, primetime_type: "TNF",
    total_odds: 310, picks: [pick, { ...pick, player_name: null, bet_type: "spread", selection: "=private()", result: "loss", parlay_killer: true }] };

function route(user, pages = []) {
    const db = {
        auth: { getUser: async () => ({ data: { user } }) },
        from(table) {
            assert.equal(table, "parlays");
            const query = {
                select(fields) {
                    assert.match(fields, /profiles\(display_name\)/);
                    assert.doesNotMatch(fields, /user_id|email|created_by|notes|title/);
                    return this;
                },
                limit() { return this; }, order() { return this; }, gt(key, value) {
                    assert.equal(key, "id"); assert.equal(value, "private"); return this;
                },
                eq(key, value) { assert.equal(key, "status"); assert.equal(value, "complete"); return this; },
                then(resolve) { resolve({ data: pages.shift() }); }
            };
            return query;
        }
    };
    return loadTs("app/api/bets/route.ts", { "@/lib/supabase-server": { getSupabaseServerClient: async () => db } }).GET;
}

test("guests cannot download and invalid filters fail before querying", async () => {
    for (const user of [null, { is_anonymous: true }]) {
        assert.equal((await route(user)(new Request("https://test/api/bets"))).status, 401);
    }
    assert.equal((await route({})(new Request("https://test/api/bets?week=23"))).status, 400);
});

test("CSV protects participant and player names and never exports account identifiers", () => {
    const { bettingCsv } = loadTs("lib/betting-csv.ts");
    const picks = [null, "private@example.com", "+SUM(1,2)", 'Pat "P", Jr', "12345678-1234-1234-1234-123456789abc"]
        .map(name => ({ ...pick, profiles: name ? { display_name: name } : null, player_name: name }));
    const csv = bettingCsv([{ ...game, picks }], false);
    assert.doesNotMatch(csv, /private|12345678/);
    assert.match(csv, /"'\+SUM\(1,2\)","TNF","BUF","'\+SUM\(1,2\)"/);
    assert.ok(csv.includes('"Pat ""P"", Jr","TNF","BUF","Pat ""P"", Jr"'));
});

test("CSV pages through completed bets and excludes account fields and raw descriptions", async () => {
    const response = await route({}, [[game], [{ ...game, id: "private", picks: [pick] }], []])(new Request("https://test/api/bets"));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const csv = await response.text();
    assert.doesNotMatch(csv, /private|user_id|=/);
    const rows = csv.trim().split("\r\n");
    assert.equal(rows.length, 4);
    assert.match(rows[0], /,Participant Name,Game Type,Team,Player Name,Bet Type,/);
    assert.match(rows[1], /,"Kyle","TNF","BUF","Josh Allen",/);
    assert.match(rows[2], /,"Kyle","TNF","BUF","","spread",/);
    assert.match(rows[1], /^1,2025,18,.*"Over 200",-125,"win",310,"loss","No",1.8,0.555556,2,1,1,0.8$/);
    assert.match(rows[2], /"Yes",1.8,0.555556,2,1,1,-1$/);
    assert.match(rows[3], /^2,/);
});
