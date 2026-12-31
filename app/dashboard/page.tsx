import { getSupabaseServerClient } from "@/lib/supabase-server";
import GameCard from "@/components/GameCard";
import CreateGameForm from "@/components/CreateGameForm";
import { ensurePrimeTimeGames } from "@/app/actions/games";
import UpcomingGameCard from "@/components/UpcomingGameCard";
import SeasonReviewCard from "@/components/SeasonReviewCard";
import MultiGameDayBanner from "@/components/MultiGameDayBanner";
import { compareGamesEarliestFirst, compareGamesNewestFirst } from "@/lib/game-time";
import { getBadBeatPickId, isBadBeatsTableMissing } from "@/lib/bad-beats";
import { isMissingNflScheduleColumn } from "@/lib/nfl-schedule-schema";
import { buildSeasonReview } from "@/lib/season-review";
import type { Parlay } from "@/lib/types";

type DashboardGame = Parlay & { schedule_hidden?: boolean };

const gameFields = `
    id, title, game_date, starts_at, status, created_by,
    total_odds, notes, season, week, primetime_type,
    picks (id, user_id, selection, player_name, bet_type, team_name, odds, is_locked, result, parlay_killer)
`;

export default async function Dashboard() {
    const supabase = await getSupabaseServerClient();
    const {
        data: { user }
    } = await supabase.auth.getUser();

    if (user) await ensurePrimeTimeGames();


    const statuses = user ? ["upcoming", "open", "locked", "complete"] : ["open", "locked", "complete"];
    const loadGames = (includeSchedule: boolean) => supabase
        .from("parlays")
        .select<string>(includeSchedule ? `schedule_hidden, schedule_notice, ${gameFields}` : gameFields)
        .in("status", statuses)
        .order("game_date", { ascending: true })
        .overrideTypes<DashboardGame[], { merge: false }>();

    const [firstLoad, { data: profiles }] = await Promise.all([
        loadGames(Boolean(user)),
        supabase.from("profiles").select("id, display_name").order("display_name")
    ]);
    const games = user && isMissingNflScheduleColumn(firstLoad.error) ? await loadGames(false) : firstLoad;
    if (games.error) {
        console.error("Error loading parlays:", games.error);
        return <main><p role="alert" className="text-red-300">Games could not be loaded. Please try again later.</p></main>;
    }

    const parlays = games.data;

    const upcomingGames =
        parlays?.filter(
            p => p.status === "upcoming" && !p.schedule_hidden
        ) ?? [];


    const currentGames = parlays
        ?.filter(p => p.status === "open" || p.status === "locked")
        .sort(compareGamesEarliestFirst) ?? [];


    const completedGames = parlays
        ?.filter(p => p.status === "complete")
        .sort(compareGamesNewestFirst) ?? [];

    const seasonReview = buildSeasonReview(parlays ?? [], profiles ?? []);
    const reviewCard = seasonReview && <SeasonReviewCard review={seasonReview} />;
    const multiGameBanner = <MultiGameDayBanner games={[...currentGames, ...upcomingGames, ...completedGames]} />;

    if (!user) {
        return <main className="space-y-10">
            {multiGameBanner}
            {reviewCard}
            {[
                { title: "Current Games", games: currentGames, empty: "No current games." },
                { title: "Completed Games", games: completedGames, empty: "No completed games." }
            ].map(section => <section key={section.title} className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                    <h2 className="text-2xl font-bold text-slate-100">{section.title}</h2>
                    <span className="rounded-full bg-slate-800 px-3 py-1 text-sm font-semibold text-slate-300">{section.games.length}</span>
                </div>
                {section.games.length ? <div className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-3 pr-4">
                    {section.games.map(parlay => <GameCard key={parlay.id} parlay={parlay}
                        profiles={profiles ?? []} currentUserId={null} />)}
                </div> : <p className="text-slate-400">{section.empty}</p>}
            </section>)}
        </main>;
    }

    const eligiblePicks = new Map<string, string>();
    if (!user.is_anonymous && profiles?.some(profile => profile.id === user.id)) {
        for (const game of completedGames) {
            const pickId = getBadBeatPickId(game);
            if (pickId) eligiblePicks.set(game.id, pickId);
        }
    }
    const pickIds = [...eligiblePicks.values()];
    const reportedPicks = new Set<string>();
    for (let offset = 0; offset < pickIds.length; offset += 100) {
        const { data, error } = await supabase.from("bad_beats").select("pick_id").in("pick_id", pickIds.slice(offset, offset + 100));
        if (error) {
            if (!isBadBeatsTableMissing(error)) console.error("Error loading Bad Beat status:", error);
            eligiblePicks.clear();
            break;
        }
        for (const report of data) reportedPicks.add(report.pick_id);
    }

    return (

        <main className="space-y-10">

            {multiGameBanner}
            {reviewCard}


            {/* CURRENT GAMES */}

            <section className="space-y-4">

                <div className="flex items-center justify-between gap-4">
                    <div>
                        <h2 className="text-2xl font-bold text-slate-100">Current Games</h2>
                    </div>
                    <span className="rounded-full bg-blue-950 px-3 py-1 text-sm font-semibold text-blue-300">
                        {currentGames.length}
                    </span>
                </div>

                {currentGames.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-10 text-center">
                        <p className="font-medium text-slate-300">No current games</p>
                        <p className="mt-1 text-sm text-slate-500">Move an upcoming matchup here when you are ready to make picks.</p>
                    </div>
                ) : (
                    <div className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-3 pr-4">
                        {currentGames.map((parlay) => (

                            <GameCard
                                key={parlay.id}
                                parlay={parlay}
                                profiles={profiles ?? []}
                                currentUserId={user.id}
                            />

                        ))}
                    </div>
                )}


            </section>





            {/* UPCOMING GAMES */}

            <section className="space-y-4">

                <div className="flex items-center justify-between gap-4">
                    <div>
                        <h2 className="text-2xl font-bold text-slate-100">Upcoming Games</h2>
                    </div>
                    <span className="rounded-full bg-slate-800 px-3 py-1 text-sm font-semibold text-slate-300">
                        {upcomingGames.length}
                    </span>
                </div>

                <div className="flex snap-x snap-mandatory items-center gap-5 overflow-x-auto pb-3 pr-4">
                    <CreateGameForm />
                    {upcomingGames.map(parlay => (
                        <UpcomingGameCard key={parlay.id} parlay={parlay} />
                    ))}
                </div>


            </section>





            {/* COMPLETED GAMES */}

            <section className="space-y-4">

                <div className="flex items-center justify-between gap-4">
                <h2 className="text-2xl font-bold text-slate-100">
                    Completed Games
                </h2>
                <span className="rounded-full bg-emerald-950 px-3 py-1 text-sm font-semibold text-emerald-300">
                    {completedGames.length}
                </span>
                </div>


                {completedGames.length === 0 && (
                    <p className="text-slate-500">
                        No completed games
                    </p>
                )}


                {completedGames.length > 0 && (
                    <div className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-3 pr-4">
                        {completedGames.map(parlay => {
                            const pickId = eligiblePicks.get(parlay.id);
                            return <GameCard
                                key={parlay.id}
                                parlay={parlay}
                                profiles={profiles ?? []}
                                currentUserId={user.id}
                                badBeat={pickId ? { pickId, reported: reportedPicks.has(pickId) } : undefined}
                            />;
                        })}
                    </div>
                )}


            </section>


        </main>

    );
}
