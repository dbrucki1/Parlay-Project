"use client";

import { useState } from "react";
import type { BadBeatEntry } from "@/lib/bad-beats";
import { formatKickoff } from "@/lib/game-time";
import { BET_TYPE_OPTIONS } from "@/lib/pick-fields";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const betTypes = new Map<string, string>(BET_TYPE_OPTIONS);

function filterOptions(options: Array<[string, string]>) {
    return [...new Map(options)].sort((a, b) => a[1].localeCompare(b[1]));
}

export default function BadBeatsList({ entries }: { entries: BadBeatEntry[] }) {
    const [player, setPlayer] = useState("");
    const [team, setTeam] = useState("");
    const [picker, setPicker] = useState("");

    if (!entries.length) {
        return <p className="rounded-xl border border-dashed border-slate-700 p-6 text-slate-400">
            No Bad Beats yet. Find a sole losing leg in Completed Games to report one.
        </p>;
    }

    const filters = [
        { label: "Player", all: "All players", value: player, setValue: setPlayer,
            options: filterOptions(entries.flatMap(entry => entry.player ? [[entry.player.toLowerCase(), entry.player]] : [])) },
        { label: "Team", all: "All teams", value: team, setValue: setTeam,
            options: filterOptions(entries.flatMap(entry => entry.team ? [[entry.team.toLowerCase(), entry.team]] : [])) },
        { label: "Picked by", all: "Everyone", value: picker, setValue: setPicker,
            options: filterOptions(entries.map(entry => [entry.pickerId, entry.picker])) }
    ];
    const visible = entries.filter(entry =>
        (!player || entry.player?.toLowerCase() === player) &&
        (!team || entry.team?.toLowerCase() === team) &&
        (!picker || entry.pickerId === picker)
    );

    return <>
        <div className="grid gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4 sm:grid-cols-3">
            {filters.map(filter => <label key={filter.label} className="grid gap-1.5 text-sm font-semibold text-slate-300">
                {filter.label}
                <select value={filter.value} onChange={event => filter.setValue(event.target.value)}
                    className="min-w-0 rounded-md border border-slate-600 bg-slate-800 px-3 py-2 text-slate-100">
                    <option value="">{filter.all}</option>
                    {filter.options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
            </label>)}
        </div>
        {visible.length ? <div className="space-y-4">
            {visible.map(entry => <BadBeatCard key={entry.pickId} entry={entry} />)}
        </div> : <p role="status" className="text-sm text-slate-400">No Bad Beats match these filters.</p>}
    </>;
}

function BadBeatCard({ entry }: { entry: BadBeatEntry }) {
    return <article id={`bad-beat-${entry.pickId}`}
        className="scroll-mt-4 rounded-xl border border-slate-700 border-l-4 border-l-rose-500 bg-slate-900 p-5 shadow-sm sm:p-6">
        <p className="flex flex-wrap gap-x-2 text-sm text-slate-400">
            <time dateTime={entry.date}>{dateFormat.format(new Date(entry.date))}</time>
            {entry.kickoff && <span>{formatKickoff(entry.kickoff)}</span>}
            {entry.matchup && <span className="font-medium text-slate-300">{entry.matchup}</span>}
        </p>
        <div className="mt-2 flex items-start justify-between gap-3">
            <h2 className="break-words text-lg font-bold text-slate-100">{entry.selection}</h2>
            <span aria-label="Leg odds" className="shrink-0 rounded-md bg-slate-800 px-2 py-1 text-sm font-semibold tabular-nums text-slate-200">
                {entry.odds > 0 ? "+" : ""}{entry.odds}
            </span>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
            <div><dt className="text-slate-400">Player</dt><dd className="font-medium text-slate-100">{entry.player ?? "—"}</dd></div>
            <div><dt className="text-slate-400">Team</dt><dd className="font-medium text-slate-100">{entry.team ?? "—"}</dd></div>
            <div><dt className="text-slate-400">Picked by</dt><dd className="font-medium text-slate-100">{entry.picker}</dd></div>
            <div><dt className="text-slate-400">Bet type</dt><dd className="font-medium text-slate-100">
                {entry.betType ? betTypes.get(entry.betType) ?? entry.betType.replaceAll("_", " ") : "—"}
            </dd></div>
        </dl>
        <div className="mt-4 rounded-lg border border-slate-700 bg-slate-950/40 p-4">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">{entry.explanation}</p>
            {entry.reporter && entry.reporter !== entry.picker && <p className="mt-2 text-xs text-slate-400">Reported by {entry.reporter}</p>}
        </div>
    </article>;
}
