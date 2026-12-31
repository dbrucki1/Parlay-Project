import { buildBetTypeWinRates, type BetTypeRecord } from "./bet-type-win-rates";
import { buildEntityWinRates } from "./entity-win-rates";
import { getFootballMetadata, getSeasonYear } from "./football-calendar";
import { compareGamesNewestFirst } from "./game-time";
import { nflMatchup } from "./nfl-teams";
import { americanOddsToDecimal, formatAmericanOdds } from "./odds";
import { getParlayOutcome, getStreakStats, isAbsoluteStinker, type ParlayOutcome } from "./parlay-stats";
import { getPrimetimeType } from "./primetime-type";
import { calculateParlayProfit } from "./profit";
import type { Parlay, Profile } from "./types";

type RecordLine = { wins: number; losses: number; pushes: number };
type ReviewGame = Parlay & { outcome: ParlayOutcome };
type Highlight = { label: string; value: string; detail?: string; emoji?: string };
type Badge = { title: string; detail: string };
type PlayerCard = { id: string; name: string; record: string; rate: string; winStreak: number; badge?: Badge };

export type SeasonReview = {
    season: string;
    record: string;
    netUnits: string;
    markets: Highlight[];
    highlights: Highlight[];
    players: PlayerCard[];
};

const minimumMarketGames = 3;
const slotLabels = { TNF: "Thursday Night", SNF: "Sunday Night", MNF: "Monday Night", special: "Special Games" };

function getRecord(results: Array<string | null | undefined>): RecordLine {
    return {
        wins: results.filter(result => result === "win").length,
        losses: results.filter(result => result === "loss").length,
        pushes: results.filter(result => result === "push").length
    };
}

function formatRecord({ wins, losses, pushes }: RecordLine) {
    return pushes ? `${wins}–${losses}–${pushes}` : `${wins}–${losses}`;
}

function winRate(record: RecordLine) {
    return record.wins / (record.wins + record.losses);
}

function formatRate(record: RecordLine) {
    return record.wins + record.losses ? `${(winRate(record) * 100).toFixed(1)}%` : "—";
}

function formatUnits(value: number | null) {
    if (value === null) return "Unavailable";
    const rounded = Number(value.toFixed(2));
    return `${rounded > 0 ? "+" : ""}${rounded.toFixed(2)} units`;
}

function countPicks(record: RecordLine) {
    return record.wins + record.losses + record.pushes;
}

function mostUsed<T extends RecordLine & { name: string }>(records: T[]) {
    return [...records].sort((a, b) => countPicks(b) - countPicks(a) || a.name.localeCompare(b.name))[0];
}

function getMarketGameCounts(games: ReviewGame[]) {
    const scopes = new Map<string, Map<string, Set<string>>>();
    for (const game of games) {
        for (const pick of game.picks) {
            const type = pick.bet_type?.trim();
            if (!type || (pick.result !== "win" && pick.result !== "loss")) continue;
            for (const scope of ["group", pick.user_id]) {
                const markets = scopes.get(scope) ?? new Map<string, Set<string>>();
                const gameIds = markets.get(type) ?? new Set<string>();
                gameIds.add(game.id);
                markets.set(type, gameIds);
                scopes.set(scope, markets);
            }
        }
    }
    return scopes;
}

function qualifiedMarkets(records: BetTypeRecord[], games?: Map<string, Set<string>>) {
    return records.filter(record => (games?.get(record.type)?.size ?? 0) >= minimumMarketGames);
}

function compareMarkets(a: BetTypeRecord, b: BetTypeRecord, direction = 1) {
    return direction * (winRate(b) - winRate(a)) ||
        (b.wins + b.losses) - (a.wins + a.losses) || a.name.localeCompare(b.name);
}

function marketHighlight(label: string, record?: BetTypeRecord, showVolume = false): Highlight {
    const detail = record && [showVolume ? `${countPicks(record)} picks` : null, formatRecord(record), formatRate(record)]
        .filter(Boolean).join(" · ");
    return { label, value: record?.name ?? "—", detail };
}

function playerLeaders(players: { name: string }[], scores: number[]) {
    const top = Math.max(0, ...scores);
    return { top, names: players.filter((_, index) => top > 0 && scores[index] === top).map(player => player.name).join(", ") };
}

function groupGamesBy<Key>(games: ReviewGame[], keyFor: (game: ReviewGame) => Key) {
    const groups = new Map<Key, ReviewGame[]>();
    for (const game of games) {
        const key = keyFor(game);
        const group = groups.get(key) ?? [];
        group.push(game);
        groups.set(key, group);
    }
    return groups;
}

export function buildSeasonReview(parlays: Parlay[], profiles: Profile[]): SeasonReview | null {
    // Keep the most recent season on the dashboard through the offseason.
    const season = parlays.reduce((latest, game) => {
        const year = getSeasonYear(game.game_date);
        return game.status !== "upcoming" && year > latest ? year : latest;
    }, "");
    const games = parlays
        .filter(game => game.status === "complete" && game.picks.length && getSeasonYear(game.game_date) === season)
        .sort((a, b) => compareGamesNewestFirst(b, a))
        .map(game => ({ ...game, outcome: getParlayOutcome(game.picks.map(pick => pick.result)) }));
    if (!games.some(game => game.week === 22)) return null;

    const picks = games.flatMap(game => game.picks);
    const outcomes = games.map(game => game.outcome);
    const groupStreaks = getStreakStats(outcomes);
    const markets = buildBetTypeWinRates(picks);
    const marketGames = getMarketGameCounts(games);
    const groupMarkets = markets.group ?? [];
    const qualified = qualifiedMarkets(groupMarkets, marketGames.get("group"));
    const bestMarket = [...qualified].sort(compareMarkets)[0];
    const lowestMarket = [...qualified].sort((a, b) => compareMarkets(a, b, -1))[0];
    const worstMarket = bestMarket && lowestMarket && winRate(lowestMarket) < winRate(bestMarket) ? lowestMarket : undefined;

    const pricedPicks = games.flatMap(game => game.picks.flatMap(pick => {
        const decimalOdds = americanOddsToDecimal(pick.odds);
        return decimalOdds === null ? [] : [{ game, pick, decimalOdds }];
    }));
    const longShot = pricedPicks.filter(entry => entry.pick.result === "win").sort((a, b) => b.decimalOdds - a.decimalOdds)[0];
    const shortLoss = pricedPicks.filter(entry => entry.pick.result === "loss").sort((a, b) => a.decimalOdds - b.decimalOdds)[0];

    const players = profiles.map(profile => {
        const playerPicks = picks.filter(pick => pick.user_id === profile.id);
        const results = playerPicks.map(pick => pick.result);
        const record = getRecord(results);
        const streaks = getStreakStats(results.filter(result => result === "win" || result === "loss"));
        const playerMarkets = markets[profile.id] ?? [];
        const specialist = qualifiedMarkets(playerMarkets, marketGames.get(profile.id))
            .filter(market => market.wins > market.losses).sort(compareMarkets)[0];
        let badge: Badge | undefined;
        if (specialist) {
            badge = { title: `${specialist.name} Specialist`, detail: `${formatRecord(specialist)} · ${formatRate(specialist)}` };
        } else if (longShot?.pick.user_id === profile.id) {
            badge = { title: "Long Shot of the Year", detail: `${longShot.pick.selection} (${formatAmericanOdds(longShot.pick.odds)})` };
        } else if (streaks.biggestWinStreak > 0) {
            badge = { title: "Best Run", detail: `${streaks.biggestWinStreak} consecutive ${streaks.biggestWinStreak === 1 ? "win" : "wins"}` };
        } else if (playerPicks.length > 0) {
            badge = { title: "Season Picks", detail: `${playerPicks.length} ${playerPicks.length === 1 ? "pick" : "picks"} recorded` };
        }
        return {
            id: profile.id, name: profile.display_name, record: formatRecord(record), rate: formatRate(record),
            winStreak: streaks.biggestWinStreak, lossStreak: streaks.biggestLossStreak, badge,
            parlayKillers: playerPicks.filter(pick => pick.parlay_killer).length
        };
    });
    const playerNames = new Map(players.map(player => [player.id, player.name]));
    const hotHand = playerLeaders(players, players.map(player => player.winStreak));
    const coldStreak = playerLeaders(players, players.map(player => player.lossStreak));
    const parlayVillain = playerLeaders(players, players.map(player => player.parlayKillers));

    const pickHighlight = (label: string, emoji: string, entry: typeof longShot | undefined): Highlight => ({
        label, emoji,
        value: entry ? `${entry.pick.selection} (${formatAmericanOdds(entry.pick.odds)})` : "—",
        detail: entry ? [playerNames.get(entry.pick.user_id), entry.pick.player_name, entry.game.title].filter(Boolean).join(" · ") : undefined
    });

    const featuredTeams = new Map<string, number>();
    for (const game of games) {
        for (const team of nflMatchup(game.title) ?? []) featuredTeams.set(team, (featuredTeams.get(team) ?? 0) + 1);
    }
    const featured = [...featuredTeams].sort(([teamA, a], [teamB, b]) => b - a || teamA.localeCompare(teamB))[0];
    const mostBetOn = mostUsed(buildEntityWinRates(picks).player.group ?? []);

    const biggestCash = games.filter(game => game.outcome === "win").flatMap(game => {
        const units = calculateParlayProfit([game]).standard;
        return units === null ? [] : [{ game, units }];
    }).sort((a, b) => b.units - a.units)[0];
    const weeks = groupGamesBy(games, game => game.week ?? getFootballMetadata(game.game_date).week);
    const bestWeek = [...weeks].flatMap(([week, slate]) => {
        const units = calculateParlayProfit(slate).standard;
        return units === null ? [] : [{ week, units, record: getRecord(slate.map(game => game.outcome)) }];
    }).sort((a, b) => b.units - a.units || a.week - b.week)[0];
    const slots = groupGamesBy(games, game => game.primetime_type ?? getPrimetimeType(game.game_date, getFootballMetadata(game.game_date).stage));
    const bestSlot = [...slots].map(([slot, slate]) => ({ slot, record: getRecord(slate.map(game => game.outcome)) }))
        .filter(({ record }) => record.wins + record.losses > 0)
        .sort((a, b) => winRate(b.record) - winRate(a.record) ||
            (b.record.wins + b.record.losses) - (a.record.wins + a.record.losses) || a.slot.localeCompare(b.slot))[0];

    return {
        season,
        record: formatRecord(getRecord(outcomes)),
        netUnits: formatUnits(calculateParlayProfit(games).standard),
        markets: [marketHighlight("The Usual Order", mostUsed(groupMarkets), true),
            marketHighlight("Best Market", bestMarket), marketHighlight("Worst Market", worstMarket)],
        highlights: [
            { label: "Hot Hand", emoji: "🔥", value: hotHand.names || "—", detail: `${hotHand.top} individual · ${groupStreaks.biggestWinStreak} group wins in a row` },
            { label: "Cold Streak", emoji: "🚽", value: coldStreak.names || "—", detail: `${coldStreak.top} individual · ${groupStreaks.biggestLossStreak} group losses in a row` },
            pickHighlight("Long Shot of the Year", "🎯", longShot),
            pickHighlight("Sure Thing Gone Wrong", "🧊", shortLoss),
            { label: "Parlay Villain", emoji: "😈", value: parlayVillain.names || "—", detail: `${parlayVillain.top} Parlay Killers` },
            { label: "Most-Bet-On Player", emoji: "⭐", value: mostBetOn?.name ?? "—", detail: mostBetOn && `${countPicks(mostBetOn)} picks` },
            { label: "Most Featured Team", emoji: "🏈", value: featured?.[0] ?? "—", detail: featured && `${featured[1]} matchups` },
            { label: "One Leg Away", emoji: "🤏", value: String(games.filter(game => game.picks.some(pick => pick.parlay_killer)).length) },
            { label: "Absolute Stinkers", emoji: "💩", value: String(games.filter(game => isAbsoluteStinker(game.picks.map(pick => pick.result))).length) },
            { label: "Biggest Cash", emoji: "💰", value: biggestCash ? formatUnits(biggestCash.units) : "—",
                detail: biggestCash && [biggestCash.game.title, ...biggestCash.game.picks.map(pick => pick.selection)].filter(Boolean).join(" · ") },
            { label: "Week of the Year", emoji: "📅", value: bestWeek ? `Week ${bestWeek.week}` : "—",
                detail: bestWeek && `${formatUnits(bestWeek.units)} · ${formatRecord(bestWeek.record)}` },
            { label: "Best Time Slot", emoji: "🌙", value: bestSlot ? slotLabels[bestSlot.slot] : "—",
                detail: bestSlot && `${formatRecord(bestSlot.record)} · ${formatRate(bestSlot.record)}` }
        ],
        players: players.map(({ id, name, record, rate, winStreak, badge }) => ({ id, name, record, rate, winStreak, badge }))
    };
}
