export const BET_TYPE_OPTIONS = [
    ["anytime_td", "Anytime Touchdown"],
    ["passing_yards", "Passing Yards"],
    ["passing_touchdowns", "Passing Touchdowns"],
    ["passing_attempts", "Passing Attempts"],
    ["passing_rushing_yards", "Passing + Rushing Yards"],
    ["completions", "Completions"],
    ["longest_completion", "Longest Completion"],
    ["interceptions", "Interceptions"],
    ["rushing_yards", "Rushing Yards"],
    ["rushing_touchdowns", "Rushing Touchdowns"],
    ["rushing_attempts", "Rushing Attempts"],
    ["longest_rush", "Longest Rush"],
    ["rushing_receiving_yards", "Rushing + Receiving Yards"],
    ["receiving_yards", "Receiving Yards"],
    ["receptions", "Receptions"],
    ["longest_reception", "Longest Reception"],
    ["tackles", "Tackles"],
    ["tackles_assists", "Tackles + Assists"],
    ["sacks", "Sacks"],
    ["field_goals", "Field Goals"],
    ["extra_points", "Extra Points"],
    ["kicking_points", "Kicking Points"],
    ["moneyline", "Moneyline"],
    ["spread", "Spread"],
    ["team_total", "Team Total"],
    ["game_total", "Game Total"],
    ["first_half_total", "First-Half Total"]
] as const;

export type BetType = (typeof BET_TYPE_OPTIONS)[number][0];

const BET_TYPES = new Set<string>(BET_TYPE_OPTIONS.map(([value]) => value));
const TEAM_MARKETS = new Set<BetType>(["moneyline", "spread", "team_total"]);
const GAME_MARKETS = new Set<BetType>(["game_total", "first_half_total"]);

export function isBetType(value: string): value is BetType {
    return BET_TYPES.has(value);
}

export function betTypeNeedsPlayer(value: BetType) {
    return !TEAM_MARKETS.has(value) && !GAME_MARKETS.has(value);
}

export function betTypeNeedsTeam(value: BetType) {
    return !GAME_MARKETS.has(value);
}

export function matchupTeams(title: string): string[] {
    const match = title.match(/^\s*([A-Z]{2,3})\s+vs\.?\s+([A-Z]{2,3})\s*$/i);
    return match ? [match[1].toUpperCase(), match[2].toUpperCase()] : [];
}
