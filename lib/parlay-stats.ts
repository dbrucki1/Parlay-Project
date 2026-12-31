export type ParlayOutcome = "win" | "loss" | "push";

export function getParlayOutcome(results: Array<string | null | undefined>): ParlayOutcome {
    if (results.some(result => result === "loss")) return "loss";
    if (results.some(result => result === "win")) return "win";
    return "push";
}

export function isAbsoluteStinker(results: Array<string | null | undefined>) {
    return results.includes("loss") && results.every(result => result === "loss" || result === "push");
}

export function getStreakStats(outcomes: ParlayOutcome[]) {
    let current: "win" | "loss" | null = null;
    let currentCount = 0;
    let biggestWinStreak = 0;
    let biggestLossStreak = 0;

    for (const outcome of outcomes) {
        if (outcome === "push") continue;
        if (outcome === current) currentCount++;
        else {
            current = outcome;
            currentCount = 1;
        }
        if (outcome === "win") biggestWinStreak = Math.max(biggestWinStreak, currentCount);
        else biggestLossStreak = Math.max(biggestLossStreak, currentCount);
    }

    return {
        recentForm: current ? `${current === "win" ? "W" : "L"}${currentCount}` : "—",
        biggestWinStreak,
        biggestLossStreak
    };
}
