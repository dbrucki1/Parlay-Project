export const BAD_BEAT_NOTE_LIMIT = 600;
export type BadBeatControl = { pickId: string; reported: boolean };

export function getBadBeatPickId(game: { status: string; picks: Array<{ id: string; result?: string | null }> }) {
    if (game.status !== "complete") return null;
    const losses = game.picks.filter(pick => pick.result === "loss");
    return losses.length === 1 ? losses[0].id : null;
}

export function isBadBeatsTableMissing(error: { code: string; message: string } | null) {
    return (error?.code === "42P01" || error?.code === "PGRST205") && /\bbad_beats\b/.test(error.message);
}

export type BadBeatEntry = {
    pickId: string;
    date: string;
    kickoff: string | null;
    matchup: string | null;
    player: string | null;
    team: string | null;
    betType: string | null;
    selection: string;
    odds: number;
    pickerId: string;
    picker: string;
    reporter: string | null;
    explanation: string;
};
