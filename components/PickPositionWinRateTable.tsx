import type { PickPositionRecord, PickPositionWinRates } from "@/lib/pick-position-win-rates";

export default function PickPositionWinRateTable({ data }: { data: PickPositionWinRates | null }) {
    return <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-sm">
        <div className="border-b border-slate-700 px-5 py-4">
            <h2 id="pick-position-heading" className="text-lg font-bold text-slate-100">Win rate by pick position</h2>
            <p className="mt-1 text-sm text-slate-400">Position 1 is the first pick locked. For games without a full lock order, positions follow entry time. Win rates count wins and losses from the 2026 season onward.</p>
        </div>
        {!data ? <p className="px-5 py-6 text-sm text-slate-400">Pick position stats are currently unavailable.</p> :
            !data.players.length ? <p className="px-5 py-6 text-sm text-slate-400">There are no players to show.</p> :
                <div className="overflow-x-auto">
                    <table aria-labelledby="pick-position-heading" className="w-full whitespace-nowrap text-sm">
                        <thead className="bg-slate-800 text-xs uppercase tracking-wide text-slate-400">
                            <tr>
                                <th scope="col" className="px-5 py-3 text-left font-semibold">Player</th>
                                {data.overall.map((_, index) => <th key={index} scope="col" className="px-5 py-3 text-right font-semibold">{index + 1}</th>)}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800 text-slate-300">
                            {data.players.map(player => <tr key={player.id}>
                                <th scope="row" className="px-5 py-4 text-left font-semibold text-slate-100">{player.name}</th>
                                {player.records.map((record, index) => <WinRateCell key={index} record={record} />)}
                            </tr>)}
                        </tbody>
                        <tfoot className="border-t border-slate-700 bg-slate-800/60 font-semibold text-slate-100">
                            <tr>
                                <th scope="row" className="px-5 py-3 text-left">Overall</th>
                                {data.overall.map((record, index) => <WinRateCell key={index} record={record} />)}
                            </tr>
                        </tfoot>
                    </table>
                </div>}
    </section>;
}

function WinRateCell({ record }: { record: PickPositionRecord }) {
    const { wins, decisions } = record;
    return <td className="px-5 py-3 text-right tabular-nums" title={decisions ? `${wins} wins in ${decisions} decided picks` : "No decided picks"}>
        {decisions ? `${((wins / decisions) * 100).toFixed(1)}%` : "—"}
    </td>;
}
