const { test } = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadTs } = require("./load-ts.cjs");
const { buildSeasonReview } = loadTs("lib/season-review.ts");

const profiles = ["Alex", "Blake"].map(name => ({ id: name, display_name: name }));

function game(id, date, week, title, picks, totalOdds = null, slot = "special") {
    return {
        id, game_date: date, week, title, total_odds: totalOdds, primetime_type: slot, status: "complete",
        picks: picks.map(([user, result, market, odds, playerName, killer = false]) => ({
            id: `${id}-${user}`, user_id: user, result, bet_type: market, odds, player_name: playerName,
            parlay_killer: killer, selection: `Pick ${id} ${user}`, team_name: "BUF"
        }))
    };
}

const superBowl = game("final", "2027-02-14", 22, "BUF vs PHI", [
    ["Alex", "push", "longest_rush", 100], ["Blake", "push", "team_total", -110]
]);

test("Season in Review appears after the latest active season's Week 22 is completed", () => {
    const previousFinal = game("old", "2026-02-08", 22, "GB vs PIT", [["Alex", "win", "spread", 100]], 100);
    const nextSeason = { ...game("next", "2027-09-10", 1, "BUF vs PHI", []), status: "upcoming" };
    assert.equal(buildSeasonReview([previousFinal, { ...superBowl, status: "locked" }], profiles), null);
    assert.equal(buildSeasonReview([previousFinal, superBowl, nextSeason], profiles).season, "2026");
    assert.equal(buildSeasonReview([superBowl, { ...nextSeason, status: "open" }], profiles), null);
});

test("recap uses season results, matchup appearances, and distinct decided games for market awards", () => {
    const washingtonGames = ["WAS vs DAL", "WSH vs JAX", "KC vs WAS"].map((title, index) =>
        game(`washington-${index}`, `2026-12-${10 + index}`, 14, title, [
            ["Alex", "win", "longest_rush", 160, "Example Runner"],
            ["Blake", "loss", "passing_yards", index === 0 ? -400 : -110, "Example Passer", true]
        ], null, "TNF")
    );
    const games = [...washingtonGames,
        game("stinker", "2026-12-21", 15, "MIN vs PIT", [
            ["Alex", "loss", "passing_yards", -110], ["Blake", "push", "passing_yards", 100]
        ], null, "MNF"),
        game("cash", "2027-01-04", 18, "SF vs BUF", [
            ["Alex", "win", "passing_yards", 250, "Example Passer"], ["Blake", "win", "longest_completion", 400]
        ], 650, "MNF"),
        game("rare", "2027-01-11", 19, "DAL vs PIT", [
            ["Alex", "win", "longest_completion", 180], ["Blake", "win", "longest_completion", 120]
        ], 150),
        superBowl
    ];
    const recap = buildSeasonReview(games.toReversed(), profiles);
    assert.equal(recap.record, "2–4–1");
    assert.equal(recap.netUnits, "+4.00 units");
    const highlights = Object.fromEntries(recap.highlights.map(item => [item.label, item]));
    assert.deepEqual(highlights["Most Featured Team"], { label: "Most Featured Team", emoji: "🏈", value: "WAS", detail: "3 matchups" });
    assert.equal(highlights["Most-Bet-On Player"].value, "Example Passer");
    assert.equal(highlights["One Leg Away"].value, "3");
    assert.equal(highlights["Absolute Stinkers"].value, "1");
    assert.equal(highlights["Biggest Cash"].value, "+6.50 units");
    assert.equal(highlights["Week of the Year"].value, "Week 18");
    assert.equal(highlights["Best Time Slot"].value, "Special Games");
    assert.match(highlights["Long Shot of the Year"].value, /\(\+400\)/);
    assert.match(highlights["Sure Thing Gone Wrong"].value, /\(-400\)/);
    assert.equal(highlights["Parlay Villain"].value, "Blake");
    assert.deepEqual(recap.markets.map(item => item.value), ["Passing Yards", "Longest Rush", "Passing Yards"]);
    assert.deepEqual(recap.players[0].badge, { title: "Longest Rush Specialist", detail: "3–0–1 · 100.0%" });
    assert.equal(recap.players[0].winStreak, 3);
    assert.equal(recap.players[1].badge.title, "Long Shot of the Year");
});

test("Games renders the review and its player cards above Current Games", async () => {
    const Page = loadTs("app/dashboard/page.tsx", {
        "@/components/GameCard": { default: () => null },
        "@/components/CreateGameForm": { default: () => null },
        "@/components/UpcomingGameCard": { default: () => null },
        "@/app/actions/games": { ensurePrimeTimeGames: async () => {} },
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user: null } }) },
            from: table => ({
                select() { return this; }, in() { return this; },
                order() { return table === "parlays" ? this : Promise.resolve({ data: profiles }); },
                overrideTypes: async () => ({ data: [superBowl] })
            })
        }) }
    }).default;
    const html = renderToStaticMarkup(await Page());
    const highlights = html.match(/Season Highlights and Player Cards<\/summary>.*?<\/dl>/s)[0];
    assert.equal([...highlights.matchAll(/<span aria-hidden="true"[^>]*>/g)].length, 12);
    assert.match(html, /2026 Season in Review.*The Usual Order.*Best Market.*Worst Market.*>Alex<.*>Blake<.*>Current Games</s);
});
