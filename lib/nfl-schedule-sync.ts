import { easternDateTime, formatKickoff, scheduledKickoffToIso } from "./game-time";
import { nflMatchup } from "./nfl-teams";
import { nflScheduleWindows, type NflFixture } from "./nfl-schedule";
import { PRIME_TIME_GAMES_2026 } from "./prime-time-schedule";

type MatchupRow = { title: string | null; game_date: string; schedule_game_id: string | null };

export type ScheduleRow = MatchupRow & {
    id: string;
    starts_at: string | null;
    status: string;
    notes: string | null;
    schedule_hidden: boolean;
    schedule_notice: string | null;
    schedule_kickoff_override: boolean;
    picks: Array<{ id: string }>;
};

type ScheduleFields = {
    schedule_game_id: string;
    game_date: string;
    starts_at: string;
    season: number;
    week: number;
    stage: NflFixture["stage"];
    primetime_type: NflFixture["type"];
};

export type ScheduleInsert = ScheduleFields & { title: string };
export type ScheduleUpdate = {
    before: Omit<ScheduleRow, "picks">;
    set: Partial<ScheduleFields> & { schedule_hidden: boolean; schedule_notice: string | null };
    requiresNoPicks: boolean;
};

export function scheduleSeason(now: Date) {
    const [year, month] = easternDateTime(now).date.split("-").map(Number);
    return month < 3 ? year - 1 : year;
}

function matchupKey(title: string | null) {
    const teams = nflMatchup(title);
    return teams ? [...teams].sort().join("/") : null;
}

function sameKickoff(a: string | null, b: string) {
    return a !== null && Date.parse(a) === Date.parse(b);
}

function matches(row: MatchupRow, game: NflFixture) {
    if (row.schedule_game_id) return row.schedule_game_id === game.id;
    // A flex can move a game from Thursday through Monday. Use the matchup across that window.
    return Math.abs(Date.parse(row.game_date) - Date.parse(game.date)) <= 4 * 86_400_000 &&
        matchupKey(row.title) === matchupKey(game.title);
}

function isLegacySeed(row: ScheduleRow) {
    const key = matchupKey(row.title);
    const seed = PRIME_TIME_GAMES_2026.find(game => game.gameDate === row.game_date && matchupKey(game.title) === key);
    if (!seed) return false;
    const notes = row.notes?.trim() ?? "";
    const seedNotes = [
        seed.window + " * WEEK " + seed.week,
        seed.window + " * " + seed.time.replace(/ (?:AM|PM) ET$/, " ET") + " * WEEK " + seed.week
    ];
    return seedNotes.includes(notes) &&
        (!row.starts_at || sameKickoff(row.starts_at, scheduledKickoffToIso(seed.gameDate, seed.time)));
}

export function planNflSchedule(fixtures: NflFixture[], rows: ScheduleRow[], dismissals: MatchupRow[], now: Date) {
    const inserts: ScheduleInsert[] = [];
    const updates: ScheduleUpdate[] = [];
    const preview = [];

    for (const { game, eligible, reason } of nflScheduleWindows(fixtures, now)) {
        const display = { eventId: game.id, title: game.title, date: game.date, startsAt: game.startsAt, week: game.week };
        if (reason === "awaiting_confirmation" || !game.startsAt || !game.title) {
            preview.push({ ...display, action: "wait", reason });
            continue;
        }
        if (dismissals.some(row => matches(row, game))) {
            if (eligible) preview.push({ ...display, action: "dismissed", reason });
            continue;
        }
        const linked = rows.find(row => row.schedule_game_id === game.id);
        const matchesForGame = linked ? [linked] : rows.filter(row => matches(row, game));
        if (matchesForGame.length > 1) {
            preview.push({ ...display, action: "review", reason: "multiple_existing_games" });
            continue;
        }
        const [row] = matchesForGame;
        const fields: ScheduleFields = {
            schedule_game_id: game.id, game_date: game.date, starts_at: game.startsAt,
            season: game.season, week: game.week, stage: game.stage, primetime_type: game.type
        };
        if (!row) {
            if (eligible) {
                inserts.push({ ...fields, title: game.title });
                preview.push({ ...display, action: "add", reason });
            }
            continue;
        }
        if (row.status === "complete") continue;

        const managed = Boolean(linked) || isLegacySeed(row);
        const followSchedule = managed && !row.schedule_kickoff_override && row.status === "upcoming" && !row.picks.length;
        const moved = row.game_date !== game.date || !sameKickoff(row.starts_at, game.startsAt);
        const hide = followSchedule && !eligible;
        const needsReview = !followSchedule && (moved || (managed && !eligible));
        const notice = needsReview ? [
            moved ? "NFL kickoff is " + game.date + " at " + formatKickoff(game.startsAt) + "." : "",
            !eligible ? "This game now overlaps another NFL game." : ""
        ].filter(Boolean).join(" ") : null;

        let action = "keep";
        if (hide && !row.schedule_hidden) action = "hide";
        else if (followSchedule && moved && eligible) action = "move";
        else if (!hide && row.schedule_hidden) action = "restore";
        else if (needsReview) action = "review";
        else if (followSchedule && !linked) action = "link";
        if (eligible || action !== "keep") {
            preview.push({ ...display, action, reason, previousDate: row.game_date, previousStartsAt: row.starts_at, notice });
        }
        if (
            row.schedule_hidden !== hide || row.schedule_notice !== notice ||
            (followSchedule && (moved || !linked))
        ) {
            const { picks, ...before } = row;
            updates.push({
                before, requiresNoPicks: followSchedule && picks.length === 0,
                set: {
                    ...(followSchedule ? fields : {}),
                    schedule_hidden: hide,
                    schedule_notice: notice
                }
            });
        }
    }
    return { inserts, updates, preview };
}
