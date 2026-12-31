const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadTs } = require("./load-ts.cjs");

function fixture({ data = null, error = null } = {}) {
    const calls = [], emails = [], refreshed = [];
    const { savePickOdds, lockPick } = loadTs("app/actions/picks.ts", {
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user: { id: "participant" } } }) },
            rpc: async (name, args) => { calls.push({ name, args }); return { data, error }; }
        }) },
        "@/lib/game-lock-email": { sendGameLockedEmails: async id => { emails.push(id); } },
        "next/cache": { revalidatePath: path => { refreshed.push(path); } }
    });
    const form = new FormData();
    form.set("parlayId", "game");
    for (const [id, previous, odds] of [["their-pick", "-110", "+140"], ["my-pick", "+200", "+200"]]) {
        form.append("oddsPickId", id);
        form.set("previousOdds-" + id, previous);
        form.set("odds-" + id, odds);
    }
    return { form, savePickOdds, lockPick, calls, emails, refreshed };
}

test("an odds-only save sends just the changed leg and refreshes the Games tab", async () => {
    const f = fixture();
    assert.deepEqual(await f.savePickOdds(f.form), { success: true });
    assert.deepEqual(f.calls, [{ name: "update_open_game_picks", args: {
        p_parlay_id: "game", p_pick_odds: [{ pick_id: "their-pick", previous_odds: -110, odds: 140 }], p_lock_pick_id: null
    } }]);
    assert.deepEqual(f.refreshed, ["/dashboard"]);
    assert.deepEqual(f.emails, []);
});

test("the closing picker saves all reviewed prices and locks in one call", async () => {
    const f = fixture({ data: "game" });
    f.form.set("lockPickId", "my-pick");
    assert.deepEqual(await f.savePickOdds(f.form), { success: true });
    assert.deepEqual(f.calls[0].args, {
        p_parlay_id: "game", p_lock_pick_id: "my-pick", p_pick_odds: [
            { pick_id: "their-pick", previous_odds: -110, odds: 140 },
            { pick_id: "my-pick", previous_odds: 200, odds: 200 }
        ]
    });
    assert.deepEqual(f.emails, ["game"]);
});

test("regular pick locking uses the same transaction and sends email only when the game locks", async () => {
    const f = fixture();
    f.form.set("pickId", "my-pick");
    await f.lockPick(f.form);
    assert.deepEqual(f.calls[0].args, { p_parlay_id: null, p_pick_odds: [], p_lock_pick_id: "my-pick" });
    assert.deepEqual(f.emails, []);
});

test("invalid odds and stale edits do not send a confirmation", async () => {
    const invalid = fixture();
    invalid.form.set("odds-their-pick", "99");
    assert.match((await invalid.savePickOdds(invalid.form)).error, /valid American odds/);
    assert.deepEqual(invalid.calls, []);

    const stale = fixture({ error: { code: "40001", message: "The picks or odds changed." } });
    stale.form.set("lockPickId", "my-pick");
    assert.match((await stale.savePickOdds(stale.form)).error, /odds changed/);
    assert.deepEqual(stale.emails, []);
    assert.deepEqual(stale.refreshed, ["/dashboard"]);
});
