"use client";

import { useState } from "react";
import WinRateChart, { WinRateSeries } from "./WinRateChart";
import type { calculateParlayProfit } from "@/lib/profit";
import type { EntityWinRates } from "@/lib/entity-win-rates";
import EntityWinRateChart from "./EntityWinRateChart";
import BetTypeWinRateChart from "./BetTypeWinRateChart";
import type { BetTypeWinRates } from "@/lib/bet-type-win-rates";
import PickPositionWinRateTable from "./PickPositionWinRateTable";
import type { PickPositionWinRates } from "@/lib/pick-position-win-rates";
import { formatPercentagePointDelta } from "@/lib/odds";

const MIN_BEAT_THE_ODDS_PICKS = 10;

export type StatsDataset = {
    value: string;
    label: string;
    completedParlays: number;
    wins: number;
    losses: number;
    winRate: string;
    profit: ReturnType<typeof calculateParlayProfit>;
    groupStats: {
        parlays: number;
        wins: number;
        losses: number;
        absoluteStinkers: number;
        parlayKillerParlays: number;
        parlayKillerLuckiness: string;
        winRate: string;
        recentForm: string;
        biggestWinStreak: number;
        biggestLossStreak: number;
        averageOdds: string;
        averageWinningOdds: string;
        impliedProbability: string;
        edge: string;
    };
    playerStats: Array<{
        id: string; name: string; wins: number; losses: number; pushes: number; parlayKillers: number;
        total: number; winRate: string; recentForm: string; biggestWinStreak: number; biggestLossStreak: number;
        averageOdds: string; averageWinningOdds: string; impliedProbability: string;
        edgePercentagePoints: number | null; validDecisionOddsCount: number;
    }>;
    chartSeries: WinRateSeries[];
    dates: string[];
    entityWinRates: EntityWinRates;
    betTypeWinRates: BetTypeWinRates;
    pickPositionWinRates?: PickPositionWinRates | null;
    opponentWinRates: EntityWinRates["team"];
};

export default function StatsDashboard({ datasets, canExport }: { datasets: StatsDataset[]; canExport: boolean }) {
    const [period, setPeriod] = useState("all");
    const stats = datasets.find(dataset => dataset.value === period) ?? datasets[0];
    const users = stats.playerStats.map(player => ({ id: player.id, name: player.name }));
    const winRates = new Map(stats.playerStats.filter(player => player.wins + player.losses > 0)
        .map(player => [player.id, player.wins / (player.wins + player.losses)]));
    const highestWinRate = Math.max(...winRates.values());
    const lowestWinRate = Math.min(...winRates.values());
    const mostParlayKillers = Math.max(0, ...stats.playerStats.map(player => player.parlayKillers));
    const bestEdge = Math.max(0, ...stats.playerStats
        .filter(player => player.validDecisionOddsCount >= MIN_BEAT_THE_ODDS_PICKS)
        .map(player => player.edgePercentagePoints ?? 0));
    const recordHeadings = ["Player", "Picks", "Wins", "Losses", "Pushes", "Parlay killers", "Win rate", "Recent form", "Best W streak", "Worst L streak"];
    const oddsHeadings = ["Player", "Average odds", "Average winning odds", "Implied win probability", "Performance vs. expected"];

    return <main className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="text-3xl font-bold tracking-tight text-slate-100">Stats</h1>
            <div className="flex items-center gap-3">
                <label htmlFor="stats-period" className="text-sm font-semibold text-slate-300">Season</label>
                <select id="stats-period" value={period} onChange={event => setPeriod(event.target.value)} className="rounded-md border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-slate-100">
                    {datasets.map(dataset => <option key={dataset.value} value={dataset.value}>{dataset.label}</option>)}
                </select>
            </div>
        </div>

        {canExport && <details className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-200">
            <summary className="cursor-pointer font-semibold text-blue-300">Export betting data</summary>
            <form action="/api/bets" method="get" className="mt-4 flex flex-wrap items-end gap-4">
                <input type="hidden" name="season" value={period} />
                <label>Week<select name="week" className="mt-1 block rounded bg-slate-800 p-2">
                    <option value="">All weeks</option>
                    {Array.from({ length: 22 }, (_, i) => <option key={i} value={i+1}>{i+1}</option>)}
                </select></label>
                <label>Game type<select name="window" className="mt-1 block rounded bg-slate-800 p-2">
                    <option value="">All games</option>
                    {["MNF", "TNF", "SNF", "special"].map(type => <option key={type}>{type}</option>)}
                </select></label>
                <label>Columns<select name="metrics" className="mt-1 block rounded bg-slate-800 p-2">
                    <option value="1">Include calculated stats</option>
                    <option value="0">Betting data only</option>
                </select></label>
                <label className="py-2"><input type="checkbox" name="includeActive" value="1" /> Include open and locked games</label>
                <button className="rounded-md bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500">Download CSV</button>
            </form>
            <p className="mt-3 text-slate-400">{stats.label} - One row per pick, including the participant’s display name. Athlete and parlay numbers apply only within this file. Unrecognized betting lines are blank. Profit assumes one unit per pick.</p>
        </details>}

        <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-sm">
            <div className="border-b border-slate-700 px-5 py-4">
                <h2 className="text-lg font-bold text-slate-100">Profit</h2>
                {stats.profit.unpricedWins > 0 && <p className="mt-2 text-sm text-amber-300">Profit is unavailable until valid total odds are entered for {stats.profit.unpricedWins} winning {stats.profit.unpricedWins === 1 ? "parlay" : "parlays"}.</p>}
            </div>
            <div className="grid gap-px bg-slate-700 sm:grid-cols-3">
                <ProfitMetric label="Standard odds" value={stats.profit.standard} />
                <ProfitMetric label="25% odds boost" value={stats.profit.boost25} />
                <ProfitMetric label="50% odds boost" value={stats.profit.boost50} />
            </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-sm">
            <div className="border-b border-slate-700 px-5 py-4">
                <h2 className="text-lg font-bold text-slate-100">Group Parlay Performance</h2>
            </div>
            <div className="divide-y divide-slate-700">
                <MetricGroup label="Results" columns={5}>
                    <GroupMetric label="Completed parlays" value={stats.groupStats.parlays} />
                    <GroupMetric label="Parlay wins" value={stats.groupStats.wins} tone="emerald" />
                    <GroupMetric label="Parlay losses" value={stats.groupStats.losses} tone="red" />
                    <GroupMetric label="Parlay win rate" value={stats.groupStats.winRate} tone="blue" />
                    <GroupMetric label="Absolute Stinkers" value={stats.groupStats.absoluteStinkers} tone="red" />
                </MetricGroup>
                <MetricGroup label="Momentum" columns={5}>
                    <GroupMetric label="Recent parlay form" value={stats.groupStats.recentForm} />
                    <GroupMetric label="Best win streak" value={stats.groupStats.biggestWinStreak} tone="emerald" />
                    <GroupMetric label="Worst loss streak" value={stats.groupStats.biggestLossStreak} tone="red" />
                    <GroupMetric label="Parlay killer parlays" value={stats.groupStats.parlayKillerParlays} tone="red" />
                    <GroupMetric label="Parlay Killer Luckiness" value={stats.groupStats.parlayKillerLuckiness} tone="amber" />
                </MetricGroup>
                <MetricGroup label="Odds">
                    <GroupMetric label="Average parlay odds" value={stats.groupStats.averageOdds} />
                    <GroupMetric label="Average winning parlay odds" value={stats.groupStats.averageWinningOdds} tone="emerald" />
                    <GroupMetric label="Implied win probability" value={stats.groupStats.impliedProbability} />
                    <GroupMetric label="Performance vs. expected" value={stats.groupStats.edge} tone="blue" />
                </MetricGroup>
            </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-sm">
            <div className="border-b border-slate-700 px-5 py-4"><h2 className="text-lg font-bold text-slate-100">Player Parlay Records</h2></div>
            {!stats.playerStats.length ? <p className="px-5 py-10 text-center text-slate-500">No completed parlays for this period.</p> :
                <div className="overflow-x-auto"><table className="w-full min-w-[50rem] text-left text-sm">
                    <thead className="bg-slate-800 text-xs uppercase tracking-wide text-slate-400"><tr>{recordHeadings.map(label => <th key={label} className="whitespace-nowrap px-5 py-3 font-semibold">{label}</th>)}</tr></thead>
                    <tbody className="divide-y divide-slate-800 whitespace-nowrap text-slate-300">{stats.playerStats.map(player => <tr key={player.id}>
                        <td className="px-5 py-4 font-semibold text-slate-100">
                            {player.name}
                            {winRates.get(player.id) === highestWinRate && <StatsEmoji label="Highest win rate">👑</StatsEmoji>}
                            {lowestWinRate < highestWinRate && winRates.get(player.id) === lowestWinRate && <StatsEmoji label="Lowest win rate">💩</StatsEmoji>}
                        </td>
                        <td className="px-5 py-4">{player.total}</td>
                        <td className="px-5 py-4 text-emerald-300">{player.wins}</td><td className="px-5 py-4 text-red-300">{player.losses}</td>
                        <td className="px-5 py-4 text-amber-300">{player.pushes}</td>
                        <td className="px-5 py-4 text-red-300">
                            {player.parlayKillers}
                            {mostParlayKillers > 0 && player.parlayKillers === mostParlayKillers && <StatsEmoji label="Most parlay killers">😈</StatsEmoji>}
                        </td>
                        <td className="px-5 py-4">{player.winRate}</td>
                        <td className="px-5 py-4 font-semibold"><RecentForm form={player.recentForm} /></td>
                        <td className="px-5 py-4 text-emerald-300">{player.biggestWinStreak}</td><td className="px-5 py-4 text-red-300">{player.biggestLossStreak}</td>
                    </tr>)}</tbody>
                </table></div>}
        </section>

        {stats.pickPositionWinRates !== undefined && <PickPositionWinRateTable data={stats.pickPositionWinRates} />}

        <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-sm">
            <div className="border-b border-slate-700 px-5 py-4"><h2 className="text-lg font-bold text-slate-100">Odds Performance</h2></div>
            {!stats.playerStats.length ? <p className="px-5 py-10 text-center text-slate-500">No completed picks for this period.</p> :
                <div className="overflow-x-auto"><table className="w-full min-w-[48rem] text-left text-sm">
                    <thead className="bg-slate-800 text-xs uppercase tracking-wide text-slate-400"><tr>{oddsHeadings.map(label => <th key={label} className="whitespace-nowrap px-5 py-3 font-semibold">{label}</th>)}</tr></thead>
                    <tbody className="divide-y divide-slate-800 text-slate-300">{stats.playerStats.map(player => <tr key={player.id}>
                        <td className="px-5 py-4 font-semibold text-slate-100">{player.name}</td><td className="px-5 py-4">{player.averageOdds}</td>
                        <td className="px-5 py-4 text-emerald-300">{player.averageWinningOdds}</td><td className="px-5 py-4">{player.impliedProbability}</td>
                        <td className="px-5 py-4 font-semibold text-blue-300">
                            {player.edgePercentagePoints === null ? "—" : formatPercentagePointDelta(player.edgePercentagePoints)}
                            {bestEdge > 0 && player.edgePercentagePoints === bestEdge && player.validDecisionOddsCount >= MIN_BEAT_THE_ODDS_PICKS &&
                                <StatsEmoji label="Beat the Odds">🐐</StatsEmoji>}
                        </td>
                    </tr>)}</tbody>
                </table></div>}
        </section>

        <section className="rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-sm">
            <div className="mb-5"><h2 className="text-lg font-bold text-slate-100">Win Percentage Over Time</h2></div>
            <WinRateChart series={stats.chartSeries} dates={stats.dates} />
        </section>
        <EntityWinRateChart data={stats.entityWinRates} users={users} />
        <BetTypeWinRateChart data={stats.betTypeWinRates} users={users} />
        <EntityWinRateChart againstTeam data={stats.opponentWinRates} users={users} />
    </main>;
}

function StatsEmoji({ label, children }: { label: string; children: string }) {
    return <> <span role="img" aria-label={label} title={label}>{children}</span></>;
}

function RecentForm({ form }: { form: string }) {
    const streak = /^([WL])(\d+)$/.exec(form);
    if (!streak) return form;
    const length = Number(streak[2]);
    const emojiCount = Math.floor(length / 3);
    if (emojiCount === 0) return form;
    const winning = streak[1] === "W";
    return <>{form}<StatsEmoji label={`${length} consecutive ${winning ? "wins" : "losses"}`}>
        {(winning ? "🔥" : "🚽").repeat(emojiCount)}
    </StatsEmoji></>;
}

function ProfitMetric({ label, value }: { label: string; value: number | null }) {
    const rounded = value === null ? null : Number(value.toFixed(2));
    return <GroupMetric label={label}
        value={rounded === null ? "Unavailable" : `${rounded > 0 ? "+" : ""}${rounded.toFixed(2)} units`}
        tone={rounded === null || rounded === 0 ? "slate" : rounded > 0 ? "emerald" : "red"} />;
}

function GroupMetric({ label, value, tone = "slate" }: {
    label: string;
    value: string | number;
    tone?: "slate" | "emerald" | "red" | "blue" | "amber";
}) {
    const valueStyles = {
        slate: "text-slate-100",
        emerald: "text-emerald-300",
        red: "text-red-300",
        blue: "text-blue-300",
        amber: "text-amber-300"
    };
    return <div className="min-h-28 bg-slate-900 px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>
        <p className={`mt-2 text-2xl font-bold ${valueStyles[tone]}`}>{value}</p>
    </div>;
}

function MetricGroup({ label, children, columns = 4 }: {
    label: string;
    children: React.ReactNode;
    columns?: 4 | 5;
}) {
    const layout = columns === 5 ? "lg:grid-cols-5 sm:max-lg:[&>:last-child]:col-span-2" : "lg:grid-cols-4";
    return <div>
        <h3 className="bg-slate-950/40 px-5 py-2 text-xs font-semibold uppercase tracking-widest text-slate-500">{label}</h3>
        <div className={`grid gap-px bg-slate-700 sm:grid-cols-2 ${layout}`}>{children}</div>
    </div>;
}
