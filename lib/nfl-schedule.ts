import type { FootballStage } from "./football-calendar";
import { easternDateTime, easternKickoffToIso } from "./game-time";
import { nflTeamCode } from "./nfl-teams";
import { getPrimetimeType } from "./primetime-type";

export const NFL_SCHEDULE_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv";

const stages = new Map<string, FootballStage>([
    ["REG", "regular"], ["WC", "wild_card"], ["DIV", "divisional"], ["CON", "conference"], ["SB", "super_bowl"]
]);
const columns = "game_id,season,game_type,week,gameday,weekday,gametime,away_team,away_score,home_team";
const gameWindow = 3 * 60 * 60_000;

export type NflFixture = {
    id: string;
    season: number;
    stage: FootballStage;
    week: number;
    date: string;
    time: string;
    startsAt: string | null;
    title: string | null;
    type: ReturnType<typeof getPrimetimeType>;
};

export function parseNflSchedule(csv: string, season: number): NflFixture[] {
    const [header, ...rows] = csv.trim().split(/\r?\n/);
    if (header.split(",", 10).join(",") !== columns) throw new Error("Unexpected NFL schedule columns.");
    const fixtures = new Map<string, NflFixture>();
    for (const row of rows) {
        // These leading columns contain identifiers, dates, times, and a numeric score.
        const [id, year, gameType, weekText, date, , rawTime, away, , home] = row.split(",", 10);
        if (year !== String(season)) continue;
        const stage = stages.get(gameType);
        if (!stage) continue;
        const week = Number(weekText);
        if (!id?.startsWith(year + "_") || fixtures.has(id) || !Number.isInteger(week) ||
            week < 1 || week > 22 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            throw new Error("Invalid NFL schedule row.");
        }
        const time = rawTime === '""' || rawTime === "TBD" || rawTime === "NA" ? "" : rawTime;
        const startsAt = time ? easternKickoffToIso(date, time) : null;
        const awayCode = nflTeamCode(away);
        const homeCode = nflTeamCode(home);
        fixtures.set(id, {
            id, season, stage, week, date, time, startsAt,
            title: awayCode && homeCode && awayCode !== homeCode ? awayCode + " vs " + homeCode : null,
            type: time >= "19:00" ? getPrimetimeType(date, stage) : "special"
        });
    }
    return [...fixtures.values()];
}

export function nflScheduleWindows(fixtures: NflFixture[], now: Date) {
    const week18 = fixtures.filter(game => game.stage === "regular" && game.week === 18);
    // nflverse can give every Week 18 game a provisional Sunday afternoon kickoff.
    const week18Assigned = week18.length === 16 && week18.every(game => game.startsAt) &&
        new Set(week18.map(game => game.date)).size > 1;
    const today = easternDateTime(now).date;
    const upcoming = fixtures.filter(game => game.startsAt ? Date.parse(game.startsAt) > now.getTime() : game.date >= today);

    return upcoming.map(game => {
        if (!game.startsAt || !game.title || (game.stage === "regular" && game.week === 18 && !week18Assigned)) {
            return { game, eligible: false, reason: "awaiting_confirmation" as const };
        }
        const kickoff = Date.parse(game.startsAt);
        const overlaps = fixtures.filter(other => other.id !== game.id && (other.startsAt
            ? Math.abs(Date.parse(other.startsAt) - kickoff) < gameWindow
            : other.date === game.date));
        if (!overlaps.length) return { game, eligible: true, reason: "standalone" as const };
        // The schedule has no network field. Two Monday evening regular-season kickoffs form the doubleheader.
        if (game.type === "MNF" && overlaps.length === 1 && overlaps[0].type === "MNF" && overlaps[0].date === game.date) {
            return { game, eligible: true, reason: "monday_doubleheader" as const };
        }
        if (overlaps.some(other => !other.startsAt || !other.title)) {
            return { game, eligible: false, reason: "awaiting_confirmation" as const };
        }
        return { game, eligible: false, reason: "overlap" as const };
    });
}

export async function loadNflSchedule(season: number) {
    const response = await fetch(NFL_SCHEDULE_URL, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error("NFL schedule download returned " + response.status);
    const fixtures = parseNflSchedule(await response.text(), season);
    const regularGames = fixtures.filter(game => game.stage === "regular").length;
    if (fixtures.length && regularGames !== 272) throw new Error("The full NFL regular-season schedule is unavailable.");
    return fixtures;
}
