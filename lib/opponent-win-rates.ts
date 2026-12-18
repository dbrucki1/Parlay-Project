import { buildEntityWinRates } from "./entity-win-rates";
import { TEAM_ABBREVIATIONS } from "./prime-time-schedule";

type Matchup = {
    title: string | null;
    picks: Array<{ user_id: string; team_name?: string | null; result?: string | null }>;
};

const teamsByNickname = new Map(
    Object.entries(TEAM_ABBREVIATIONS).map(([name, code]) => [name.toUpperCase(), code])
);
const teamCodes = new Set(teamsByNickname.values());

function teamCode(name?: string | null) {
    const label = name?.trim().toUpperCase();
    if (!label) return;
    if (teamCodes.has(label)) return label;
    // NFL nicknames are single words, including when a city precedes them.
    return teamsByNickname.get(label.split(/\s+/).at(-1)!);
}

export function buildOpponentWinRates(games: Matchup[]) {
    const picksByOpponent = games.flatMap(game => {
        const teams = game.title?.split(/\s+(?:vs\.?|at)\s+|\s*@\s*/i);
        if (teams?.length !== 2) return [];

        const first = teamCode(teams[0]);
        const second = teamCode(teams[1]);
        if (!first || !second || first === second) return [];

        return game.picks.flatMap(pick => {
            const team = teamCode(pick.team_name);
            const opponent = team === first ? second : team === second ? first : null;
            return opponent ? [{ user_id: pick.user_id, result: pick.result, team_name: opponent }] : [];
        });
    });
    return buildEntityWinRates(picksByOpponent).team;
}
