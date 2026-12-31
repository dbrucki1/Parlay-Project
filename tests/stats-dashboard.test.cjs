const { test } = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadTs } = require("./load-ts.cjs");

function seasonGames(year, count, results) {
    return Array.from({ length: count }, (_, index) => {
        const id = `${year}-12-${String(index + 1).padStart(2, "0")}`;
        return {
            id, game_date: id, starts_at: null, status: "complete", total_odds: 400,
            picks: results(index).map(([name, result, parlayKiller = false, odds = 110]) => ({
                id: `${id}-${name}`, user_id: name, odds, result, parlay_killer: parlayKiller
            }))
        };
    });
}

function loadStatsPage(games, getPeriod, { positions = {}, names = ["Alex", "Blake", "Casey", "Drew"] } = {}) {
    const profiles = names.map(name => ({ id: name, display_name: name }));
    return loadTs("app/stats/page.tsx", {
        react: { ...React, useState: initial => React.useState(initial === "all" ? getPeriod() : initial) },
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user: null } }) },
            rpc: async () => ({ data: positions, error: null }),
            from: table => ({
                select() { return this; }, eq() { return this; }, order() { return this; },
                then(resolve) { return Promise.resolve({ data: table === "parlays" ? games : profiles }).then(resolve); }
            })
        }) }
    }).default;
}

const playerRow = (html, name) => html.match(new RegExp(`<tr><td[^>]*>${name}.*?</tr>`, "s"))[0];

test("player record emojis follow the selected season and current decided-pick streaks", async () => {
    const games = [
        ...seasonGames(2024, 2, () => [["Alex", "win"], ["Blake", "win"]]),
        ...seasonGames(2025, 6, index => [
            ["Alex", "loss", true], ["Blake", "win"], ["Casey", index < 3 ? "win" : "push"], ["Drew", "push"]
        ]),
        ...seasonGames(2026, 8, index => index === 6 ? [["Alex", "push"], ["Blake", "push"]] : [
            ["Alex", "win"], ["Blake", "loss", true], ["Drew", "push"]
        ])
    ];
    let period = "2025";
    const Page = loadStatsPage(games, () => period);
    const dashboard = await Page();
    const records = () => renderToStaticMarkup(dashboard).match(/>Player Parlay Records<\/h2>.*?<\/tbody>/s)[0];

    const previousSeason = records();
    assert.match(playerRow(previousSeason, "Alex"), /Alex .*💩.*6 .*😈.*L6 .*🚽🚽</s);
    assert.match(playerRow(previousSeason, "Blake"), /Blake .*👑.*W6 .*🔥🔥</s);
    assert.match(playerRow(previousSeason, "Casey"), /Casey .*👑.*W3 .*🔥</s);
    assert.doesNotMatch(playerRow(previousSeason, "Drew"), /👑|💩|😈|🔥|🚽/);

    period = "2026";
    const currentSeason = records();
    assert.match(playerRow(currentSeason, "Alex"), /Alex .*👑.*W7 .*🔥🔥</s);
    assert.match(playerRow(currentSeason, "Blake"), /Blake .*💩.*7 .*😈.*L7 .*🚽🚽</s);

    period = "2024";
    const tiedSeason = records();
    assert.equal([...tiedSeason.matchAll(/👑/g)].length, 2);
    assert.doesNotMatch(tiedSeason, /💩|😈|🔥|🚽/);
});

test("Beat the Odds marks the biggest positive edge with at least ten decisions at valid odds", async () => {
    const games = [
        ...seasonGames(2024, 10, index => [
            ["Alex", index < 5 ? "win" : "loss", false, 100], ["Blake", "loss", false, 100]
        ]),
        ...seasonGames(2025, 11, index => {
            const leaderResult = index < 8 ? "win" : index < 10 ? "loss" : "push";
            return [
                ["Alex", "win", false, -500],
                ["Blake", leaderResult, false, 100],
                ["Casey", index === 9 ? "push" : "win", false, index === 10 ? 0 : 500],
                ["Drew", leaderResult, false, 100]
            ];
        }),
        ...seasonGames(2026, 10, () => [["Alex", "win", false, 100], ["Blake", "loss", false, 100]])
    ];
    let period = "2025";
    const Page = loadStatsPage(games, () => period);
    const dashboard = await Page();
    const oddsStats = () => renderToStaticMarkup(dashboard).match(/>Odds Performance<\/h2>.*?<\/tbody>/s)[0];

    const odds = oddsStats();
    assert.match(playerRow(odds, "Alex"), /16\.67 points above<\/td>/);
    assert.match(playerRow(odds, "Casey"), /83\.33 points above<\/td>/);
    for (const winner of ["Blake", "Drew"]) {
        assert.match(playerRow(odds, winner), /30\.00 points above .*aria-label="Beat the Odds"[^>]*>🐐<\/span><\/td>/);
    }

    period = "2026";
    assert.match(playerRow(oddsStats(), "Alex"), /50\.00 points above .*🐐/);
    period = "2024";
    assert.match(oddsStats(), /Even with expected/);
    assert.doesNotMatch(oddsStats(), /🐐/);
});

test("win rates by pick position follow the season and pool wins and losses in the overall row", async () => {
    const currentSeason = seasonGames(2026, 5, index => index < 4 ? [
        ["Alex", index === 3 ? "loss" : "win"], ["Blake", index === 3 ? "win" : "loss"], ["Casey", "push"]
    ] : [["Blake", "loss"], ["Casey", "push"], ["Alex", "win"]]);
    const previousSeason = seasonGames(2025, 2, index => index === 0 ? [
        ["Casey", "win"], ["Alex", "loss"], ["Blake", "win"]
    ] : [["Alex", "win"], ["Blake", "loss"], ["Casey", "loss"]]);
    const positions = Object.fromEntries(currentSeason.flatMap(game =>
        game.picks.map((pick, index) => [pick.id, index + 1])
    ));
    let period = "2026";
    const Page = loadStatsPage([...currentSeason, ...previousSeason], () => period, { positions, names: ["Casey", "Alex", "Blake"] });
    const dashboard = await Page();
    const readTable = () => renderToStaticMarkup(dashboard).match(/<table aria-labelledby="pick-position-heading".*?<\/table>/s)[0];
    const readRates = (table, player) => {
        const row = table.match(new RegExp(`<tr><th scope="row"[^>]*>${player}<\\/th>(.*?)<\\/tr>`, "s"))[1];
        return [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(match => match[1]);
    };

    const table = readTable();
    assert.deepEqual([...table.matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map(match => match[1]), ["Player", "1", "2", "3"]);
    assert.deepEqual(readRates(table, "Alex"), ["75.0%", "—", "100.0%"]);
    assert.deepEqual(readRates(table, "Blake"), ["0.0%", "25.0%", "—"]);
    assert.deepEqual(readRates(table, "Casey"), ["—", "—", "—"]);
    assert.deepEqual(readRates(table.slice(table.indexOf("<tfoot")), "Overall"), ["60.0%", "25.0%", "100.0%"]);

    period = "all";
    assert.deepEqual(readRates(readTable(), "Overall"), ["60.0%", "25.0%", "100.0%"]);
    period = "2025";
    assert.doesNotMatch(renderToStaticMarkup(dashboard), /pick-position-heading/);
});

test("Absolute Stinkers counts completed losses with zero winning legs for the selected season", async () => {
    const legResults = [["loss", "loss"], ["loss", "push"], ["loss", "win"], ["push", "push"], ["loss", null]];
    const games = [
        ...seasonGames(2026, legResults.length, index => [["Alex", legResults[index][0]], ["Blake", legResults[index][1]]]),
        ...seasonGames(2025, 1, () => [["Alex", "loss"], ["Blake", "loss"]])
    ];
    let period = "2026";
    const Page = loadStatsPage(games, () => period);
    const dashboard = await Page();
    const stinkerCount = () => {
        const groupSection = renderToStaticMarkup(dashboard).match(/>Group Parlay Performance<\/h2>.*?<\/section>/s)[0];
        return Number(groupSection.match(/>Absolute Stinkers<\/p><p[^>]*>(\d+)<\/p>/)[1]);
    };
    assert.equal(stinkerCount(), 2);
    period = "2025";
    assert.equal(stinkerCount(), 1);
    period = "all";
    assert.equal(stinkerCount(), 3);
});

test("Parlay Killer Luckiness counts the share of losses that were Parlay Killer Parlays", async () => {
    const games = [
        ...seasonGames(2026, 5, index => {
            if (index < 2) return [["Alex", "loss", true], ["Blake", "win"]];
            const result = ["loss", "win", "push"][index - 2];
            return [["Alex", result], ["Blake", result]];
        }),
        ...seasonGames(2025, 1, () => [["Alex", "win"], ["Blake", "win"]]),
        ...seasonGames(2024, 1, () => [["Alex", "loss"], ["Blake", "loss"]])
    ];
    let period = "2026";
    const Page = loadStatsPage(games, () => period);
    const dashboard = await Page();
    const readLuckiness = () => renderToStaticMarkup(dashboard)
        .match(/>Parlay Killer Luckiness<\/p><p[^>]*>(.*?)<\/p>/)[1];
    assert.equal(readLuckiness(), "66.67%");
    period = "2025";
    assert.equal(readLuckiness(), "—");
    period = "2024";
    assert.equal(readLuckiness(), "0.00%");
});
