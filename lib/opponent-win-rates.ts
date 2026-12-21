import { buildEntityWinRates } from "./entity-win-rates";
import { nflMatchup, nflTeamCode } from "./nfl-teams";

type Matchup = {
    title: string | null;
    picks: Array<{ user_id: string; team_name?: string | null; result?: string | null }>;
};

export function buildOpponentWinRates(games: Matchup[]) {
    const picksByOpponent = games.flatMap(game => {
        const teams = nflMatchup(game.title);
        if (!teams) return [];
        const [first, second] = teams;

        return game.picks.flatMap(pick => {
            const team = nflTeamCode(pick.team_name);
            const opponent = team === first ? second : team === second ? first : null;
            return opponent ? [{ user_id: pick.user_id, result: pick.result, team_name: opponent }] : [];
        });
    });
    return buildEntityWinRates(picksByOpponent).team;
}
