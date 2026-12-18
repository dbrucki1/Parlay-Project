const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadTs } = require("./load-ts.cjs");
const { buildEntityWinRates } = loadTs("lib/entity-win-rates.ts");
const { buildOpponentWinRates } = loadTs("lib/opponent-win-rates.ts");

test("entity records pool group picks, isolate users, and exclude pushes from decisions", () => {
    const data = buildEntityWinRates([
        { user_id: "u1", player_name: " Jane Doe ", team_name: "Jets", result: "win" },
        { user_id: "u2", player_name: "jane doe", team_name: "Jets", result: "loss" },
        { user_id: "u1", player_name: "Jane Doe", team_name: "Jets", result: "push" },
        { user_id: "u1", player_name: "Jane Doe", team_name: "Jets", result: null },
        { user_id: "u1", player_name: null, team_name: "Jets", result: "win" }
    ]);
    assert.deepEqual(data.player.group, [{ name: "Jane Doe", wins: 1, losses: 1, pushes: 1 }]);
    assert.deepEqual(data.player.u1, [{ name: "Jane Doe", wins: 1, losses: 0, pushes: 1 }]);
    assert.deepEqual(data.player.u2, [{ name: "jane doe", wins: 0, losses: 1, pushes: 0 }]);
    assert.deepEqual(data.team.group, [{ name: "Jets", wins: 2, losses: 1, pushes: 1 }]);
});

test("opponent records use the other team in each matchup and skip ambiguous picks", () => {
    const pick = { user_id: "u1", team_name: "BUF", result: "win" };
    const data = buildOpponentWinRates([
        { title: "BUF vs KC", picks: [
            pick,
            { user_id: "u2", team_name: "kc", result: "loss" },
            { ...pick, team_name: null },
            { ...pick, team_name: "MIA" },
            { ...pick, result: null }
        ] },
        { title: "Buffalo Bills at Kansas City Chiefs", picks: [{ ...pick, team_name: " Bills ", result: "push" }] },
        { title: "Chiefs vs. Bills", picks: [{ ...pick, user_id: "u2", result: "loss" }] },
        { title: "BUF vs BUF", picks: [pick] },
        { title: "BUF vs ABC", picks: [pick] },
        { title: null, picks: [pick] }
    ]);

    assert.deepEqual(data, {
        group: [
            { name: "KC", wins: 1, losses: 1, pushes: 1 },
            { name: "BUF", wins: 0, losses: 1, pushes: 0 }
        ],
        u1: [{ name: "KC", wins: 1, losses: 0, pushes: 1 }],
        u2: [
            { name: "BUF", wins: 0, losses: 1, pushes: 0 },
            { name: "KC", wins: 0, losses: 1, pushes: 0 }
        ]
    });
});
