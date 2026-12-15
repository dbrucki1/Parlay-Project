import { getSupabaseServerClient } from "@/lib/supabase-server";
import { bettingCsv, windows } from "@/lib/betting-csv";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
    const db = await getSupabaseServerClient();
    const { data: { user }, error } = await db.auth.getUser();
    if (error || !user || user.is_anonymous) return new Response("Sign in to export bets.", { status: 401, headers });

    const params = new URL(request.url).searchParams;
    const season = params.get("season") ?? "all";
    const week = params.get("week");
    const window = params.get("window");
    if ((season !== "all" && !/^20\d{2}$/.test(season)) ||
        (week && !/^([1-9]|1\d|2[0-2])$/.test(week)) || (window && !windows.includes(window))) {
        return new Response("Invalid filters.", { status: 400, headers });
    }

    const games = [];
    let cursor: string | undefined;
    while (true) {
        let query = db.from("parlays").select(
            "id,game_date,week,primetime_type,total_odds,picks(profiles(display_name),team_name,player_name,bet_type,selection,odds,result,parlay_killer)"
        ).order("id").limit(250);
        if (cursor) query = query.gt("id", cursor);
        if (season !== "all") query = query.gte("game_date", season + "-03-01").lt("game_date", (Number(season) + 1) + "-03-01");
        if (week) query = query.eq("week", Number(week));
        if (window) query = query.eq("primetime_type", window);
        query = params.get("includeActive") === "1" ? query.in("status", ["open", "locked", "complete"]) : query.eq("status", "complete");
        const { data, error } = await query;
        if (error || !data) return new Response("Export failed. Try again later.", { status: 500, headers });
        if (!data.length) break;
        games.push(...data);
        cursor = data[data.length - 1].id;
    }
    return new Response(bettingCsv(games, params.get("metrics") !== "0"), {
        headers: { ...headers, "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="bets-' + season + '.csv"',
            "X-Content-Type-Options": "nosniff" }
    });
}
