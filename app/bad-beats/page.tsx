import { redirect } from "next/navigation";
import BadBeatsList from "@/components/BadBeatsList";
import { isBadBeatsTableMissing, type BadBeatEntry } from "@/lib/bad-beats";
import { compareGamesNewestFirst } from "@/lib/game-time";
import { nflTeamCode } from "@/lib/nfl-teams";
import { getSupabaseServerClient } from "@/lib/supabase-server";

type BadBeatRow = {
    pick_id: string;
    explanation: string;
    reporter: { display_name: string } | null;
    picks: {
        user_id: string;
        player_name: string | null;
        team_name: string | null;
        bet_type: string | null;
        selection: string;
        odds: number;
        bettor: { display_name: string } | null;
        parlays: { id: string; title: string | null; game_date: string; starts_at: string | null };
    };
};

export default async function BadBeatsPage() {
    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.is_anonymous) redirect("/login");

    const reports: BadBeatRow[] = [];
    const pageSize = 250;
    let after: string | undefined;
    let message = "";
    for (;;) {
        let query = supabase.from("bad_beats").select(`
            pick_id, explanation, reporter:profiles(display_name),
            picks!inner(
                user_id, player_name, team_name, bet_type, selection, odds,
                bettor:profiles(display_name), parlays!inner(id, title, game_date, starts_at)
            )
        `).order("pick_id").limit(pageSize);
        if (after) query = query.gt("pick_id", after);
        const { data, error } = await query.overrideTypes<BadBeatRow[], { merge: false }>();
        if (error) {
            if (isBadBeatsTableMissing(error)) {
                message = "Bad Beats is awaiting database setup.";
            } else {
                console.error("Error loading Bad Beats:", error);
                message = "Bad Beats could not be loaded. Please try again later.";
            }
            break;
        }
        reports.push(...data);
        if (data.length < pageSize) break;
        after = data[data.length - 1].pick_id;
    }

    const entries = reports.sort((a, b) => compareGamesNewestFirst(a.picks.parlays, b.picks.parlays))
        .map(({ pick_id, explanation, reporter, picks }): BadBeatEntry => ({
            pickId: pick_id,
            explanation,
            date: picks.parlays.game_date,
            kickoff: picks.parlays.starts_at,
            matchup: picks.parlays.title,
            player: picks.player_name?.trim() || null,
            team: nflTeamCode(picks.team_name) ?? (picks.team_name?.trim() || null),
            betType: picks.bet_type,
            selection: picks.selection,
            odds: picks.odds,
            pickerId: picks.user_id,
            picker: picks.bettor?.display_name ?? "Group member",
            reporter: reporter?.display_name ?? null
        }));

    return <div className="space-y-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-100">Bad Beats</h1>
        {message ? <p role="alert" className="text-red-300">{message}</p> : <BadBeatsList entries={entries} />}
    </div>;
}
