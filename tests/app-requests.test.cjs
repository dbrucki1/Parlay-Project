const { test } = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadTs } = require("./load-ts.cjs");

const requestId = "11111111-1111-4111-8111-111111111111";

test("App Requests groups by status, orders by the appropriate date, and shows controls to signed-in members", async () => {
    const request = (id, status, createdDay, deployedDay) => ({
        id, explanation: id, status, creator: { display_name: "Jordan" },
        created_at: "2026-12-" + createdDay + "T12:00:00Z",
        deployed_at: deployedDay ? "2026-12-" + deployedDay + "T12:00:00Z" : null
    });
    const rows = [
        request("Newer submitted", "submitted", "21"),
        request("Older submitted", "submitted", "18"),
        request("Newer approved", "approved", "19"),
        request("Older approved", "approved", "12"),
        request("Deployed earlier", "deployed", "08", "16"),
        request("Deployed later", "deployed", "05", "20")
    ];
    const Page = loadTs("app/app-requests/page.tsx", {
        "@/app/actions/app-requests": { advanceAppRequest: async () => ({}) },
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user: { id: "member" } } }) },
            from(table) {
                if (table === "profiles") return {
                    select() { return this; }, eq() { return this; },
                    maybeSingle: async () => ({ error: null, data: { id: "member" } })
                };
                assert.equal(table, "app_requests");
                return {
                    select() { return this; }, order() { return this; }, limit() { return this; },
                    overrideTypes: async () => ({ error: null, data: rows })
                };
            }
        }) }
    }).default;
    const member = renderToStaticMarkup(await Page());
    assert.match(member, /What would you like to see in the app\?.*<textarea/s);
    assert.match(member, /Older submitted.*Newer submitted.*Older approved.*Newer approved.*Deployed later.*Deployed earlier/s);
    assert.match(member, /Jordan/);
    assert.equal([...member.matchAll(/>Approve<\/button>/g)].length, 2);
    assert.equal([...member.matchAll(/>Mark deployed<\/button>/g)].length, 2);
});

test("guests cannot load App Requests or see its tab", async () => {
    const Page = loadTs("app/app-requests/page.tsx", {
        "@/app/actions/app-requests": {},
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user: null } }) },
            from() { throw new Error("Guests should not query app requests"); }
        }) },
        "next/navigation": { redirect: href => { throw new Error(href); } }
    }).default;
    await assert.rejects(Page(), /\/login/);
    const Tabs = loadTs("components/DashboardTabs.tsx", { "next/navigation": { usePathname: () => "/app-requests" } }).default;
    assert.doesNotMatch(renderToStaticMarkup(React.createElement(Tabs, { isGuest: true })), /App Requests/);
    assert.match(renderToStaticMarkup(React.createElement(Tabs)), /aria-current="page"[^>]*>App Requests/);
});

test("request actions use the signed-in author and compare the previous status before updating", async () => {
    let user = null;
    let updateResult = { data: { id: requestId }, error: null };
    const inserts = [];
    const updates = [];
    const refreshed = [];
    const { createAppRequest, advanceAppRequest } = loadTs("app/actions/app-requests.ts", {
        "@/lib/supabase-server": { getSupabaseServerClient: async () => ({
            auth: { getUser: async () => ({ data: { user } }) },
            from(table) {
                assert.equal(table, "app_requests");
                return {
                    insert: async values => { inserts.push(values); return { error: null }; },
                    update(values) { updates.push({ values, filters: [] }); return this; },
                    eq(column, value) { updates.at(-1).filters.push([column, value]); return this; },
                    select() { return this; },
                    maybeSingle: async () => updateResult
                };
            }
        }) },
        "next/cache": { revalidatePath: url => refreshed.push(url) }
    });
    const form = new FormData();
    form.set("explanation", "  Add playoff standings.  ");
    form.set("created_by", "another-user");
    form.set("status", "deployed");
    form.set("requestId", requestId);
    assert.match((await createAppRequest(form)).error, /Sign in/);
    assert.match((await advanceAppRequest({}, form)).error, /Sign in/);
    assert.equal(inserts.length + updates.length, 0);

    user = { id: "member" };
    assert.deepEqual(await createAppRequest(form), {});
    assert.deepEqual(inserts, [{ created_by: "member", explanation: "Add playoff standings." }]);
    assert.deepEqual(await advanceAppRequest({}, form), {});
    assert.deepEqual(updates, [{ values: { status: "deployed" }, filters: [["id", requestId], ["status", "approved"]] }]);
    assert.deepEqual(refreshed, ["/app-requests", "/app-requests"]);
    updateResult = { data: null, error: null };
    assert.match((await advanceAppRequest({}, form)).error, /current status/);
    form.set("explanation", "     ");
    assert.match((await createAppRequest(form)).error, /Enter a request/);
    assert.equal(inserts.length, 1);
});
