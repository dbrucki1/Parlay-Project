import { americanOddsToDecimal } from "./odds";
import { isBetType } from "./pick-fields";
import { TEAM_ABBREVIATIONS } from "./prime-time-schedule";

const teams = new Set(Object.values(TEAM_ABBREVIATIONS));
export const windows = ["MNF", "TNF", "SNF", "special"];

type Participant = { display_name: string };

type Game = {
    game_date: string;
    week: number | null;
    primetime_type: string;
    total_odds: number | null;
    picks: {
        profiles: Participant | Participant[] | null;
        team_name: string | null;
        player_name: string | null;
        bet_type: string | null;
        selection: string;
        odds: number;
        result: string | null;
        parlay_killer: boolean;
    }[];
};

function cell(value: string | number | null) {
    if (typeof value === "number") return String(value);
    const text = (value ?? "").trim().replaceAll('"', '""');
    return '"' + (/^[=+@-]/.test(text) ? "'" : "") + text + '"';
}

// Extract only a bounded market line. Never copy the original description.
function line(selection: string) {
    const match = selection.match(/\b(over|under|o|u)\s*(\d{1,3}(?:\.\d{1,2})?)(?![\w.])/i);
    if (match) return (match[1][0].toLowerCase() === "o" ? "Over " : "Under ") + match[2];
    return selection.trim().match(/^(?:[+-]\d{1,3}(?:\.\d{1,2})?|\d{1,3}\+|yes|no)$/i)?.[0] ?? "";
}

export function bettingCsv(games: Game[], metrics: boolean) {
    const rows = ["Parlay Reference,Season,Week,Game Date,Participant Name,Game Type,Team,Athlete Reference,Bet Type,Selection Line,Bet Odds,Bet Result,Parlay Odds,Parlay Result,Parlay Killer" +
        (metrics ? ",Decimal Odds,Implied Probability,Leg Count,Winning Legs,Losing Legs,Pick Profit (1 unit)" : "")];
    const athletes = new Map<string, number>();
    for (const [index, game] of games.entries()) {
        const [year, month] = game.game_date.split("-").map(Number);
        const legs = game.picks;
        const wins = legs.filter(p => p.result === "win").length;
        const losses = legs.filter(p => p.result === "loss").length;
        const settled = legs.every(p => ["win", "loss", "push"].includes(p.result ?? ""));
        const outcome = !settled ? "" : losses ? "loss" : wins ? "win" : "push";
        for (const pick of legs) {
            const participant = Array.isArray(pick.profiles) ? pick.profiles[0] : pick.profiles;
            const displayName = participant?.display_name?.replace(/[\x00-\x1f]/g, " ").trim() ?? "";
            const name = pick.player_name?.trim().toLowerCase();
            if (name && !athletes.has(name)) athletes.set(name, athletes.size + 1);
            const decimal = americanOddsToDecimal(pick.odds);
            const profit = pick.result === "loss" ? -1 : pick.result === "push" ? 0 :
                pick.result === "win" && decimal ? decimal - 1 : null;
            const row = [
                index + 1, month <= 2 ? year - 1 : year, game.week, game.game_date,
                /\S+@\S+\.\S+|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/i.test(displayName) ? "" : displayName,
                windows.includes(game.primetime_type) ? game.primetime_type : "",
                pick.team_name && teams.has(pick.team_name) ? pick.team_name : "",
                name ? athletes.get(name)! : "", pick.bet_type && isBetType(pick.bet_type) ? pick.bet_type : "",
                line(pick.selection), pick.odds,
                pick.result && ["win", "loss", "push"].includes(pick.result) ? pick.result : "",
                game.total_odds, outcome, settled ? (pick.parlay_killer ? "Yes" : "No") : ""
            ];
            if (metrics) row.push(decimal && Number(decimal.toFixed(6)), decimal && Number((1 / decimal).toFixed(6)),
                legs.length, wins, losses, profit === null ? null : Number(profit.toFixed(6)));
            rows.push(row.map(cell).join(","));
        }
    }
    return rows.join("\r\n") + "\r\n";
}
