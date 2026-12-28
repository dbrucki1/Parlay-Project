export type PickPositionRecord = { wins: number; decisions: number };

export type PickPositionWinRates = {
    players: { id: string; name: string; records: PickPositionRecord[] }[];
    overall: PickPositionRecord[];
};

export function buildPickPositionWinRates(
    picks: { id: string; user_id: string; result: string | null }[],
    profileNames: ReadonlyMap<string, string>,
    positions: Readonly<Record<string, number | undefined>>
): PickPositionWinRates {
    const emptyRecords = () => Array.from({ length: profileNames.size }, () => ({ wins: 0, decisions: 0 }));
    const overall = emptyRecords();
    const players = [...profileNames].map(([id, name]) => ({ id, name, records: emptyRecords() }))
        .sort((a, b) => a.name.localeCompare(b.name));
    const playersById = new Map(players.map(player => [player.id, player]));

    for (const pick of picks) {
        const position = positions[pick.id];
        if (position === undefined || (pick.result !== "win" && pick.result !== "loss")) continue;
        const playerRecord = playersById.get(pick.user_id)?.records[position - 1];
        const overallRecord = overall[position - 1];
        if (!playerRecord || !overallRecord) continue;
        for (const record of [playerRecord, overallRecord]) {
            record.decisions++;
            if (pick.result === "win") record.wins++;
        }
    }

    return { players, overall };
}
