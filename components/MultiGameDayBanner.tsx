import { compareGamesEarliestFirst, easternDateTime, formatKickoff, GAME_TIME_ZONE } from "@/lib/game-time";
import type { Parlay } from "@/lib/types";

const dateFormat = new Intl.DateTimeFormat("en-US", {
    timeZone: GAME_TIME_ZONE, weekday: "long", month: "long", day: "numeric"
});

export default function MultiGameDayBanner({ games, now = new Date() }: { games: Parlay[]; now?: Date }) {
    const today = easternDateTime(now).date;
    const byDate = new Map<string, Parlay[]>();
    for (const game of games) {
        if (game.game_date < today || (game.status === "complete" && game.game_date !== today)) continue;
        const slate = byDate.get(game.game_date) ?? [];
        slate.push(game);
        byDate.set(game.game_date, slate);
    }

    const day = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))
        .find(([, slate]) => slate.length > 1 && slate.some(game => game.status !== "complete"));
    if (!day) return null;

    const [date, slate] = day;
    const heading = date === today ? "today" : "on " + dateFormat.format(new Date(date + "T12:00:00Z"));

    return <section aria-labelledby="multi-game-day-heading"
        className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-amber-200 sm:px-5">
        <h2 id="multi-game-day-heading" className="flex items-center gap-2 font-semibold">
            <span aria-hidden="true">🏈</span>
            {slate.length} games {heading}
        </h2>
        <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-amber-100">
            {slate.sort(compareGamesEarliestFirst).map(game => <li key={game.id}>
                <span className="font-medium">{game.title}</span>
                {" · "}
                {game.starts_at ? <time dateTime={game.starts_at}>{formatKickoff(game.starts_at)}</time> : "Kickoff TBD"}
            </li>)}
        </ul>
    </section>;
}
