import type { SeasonReview } from "@/lib/season-review";

export default function SeasonReviewCard({ review }: { review: SeasonReview }) {
    return <section aria-labelledby="season-review-heading" className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-sm">
        <div className="bg-linear-to-br from-blue-950 to-slate-900 p-5 sm:p-7">
            <h2 id="season-review-heading" className="text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
                {review.season} Season in Review
            </h2>
            <dl className="mt-5 grid grid-cols-2 gap-4 sm:max-w-lg">
                <div>
                    <dt className="text-sm text-slate-300">Parlay Record</dt>
                    <dd className="text-2xl font-bold tabular-nums text-slate-100">{review.record}</dd>
                </div>
                <div>
                    <dt className="text-sm text-slate-300">Net Units</dt>
                    <dd className="text-2xl font-bold tabular-nums text-blue-200">{review.netUnits}</dd>
                </div>
            </dl>
        </div>

        <dl className="grid gap-px border-y border-slate-700 bg-slate-700 sm:grid-cols-3">
            {review.markets.map(market => <Highlight key={market.label} item={market} />)}
        </dl>

        <details className="p-5 sm:p-7" open>
            <summary className="cursor-pointer font-semibold text-blue-200">Season Highlights and Player Cards</summary>
            <dl className="mt-4 grid gap-px overflow-hidden rounded-xl border border-slate-700 bg-slate-700 sm:grid-cols-2 lg:grid-cols-3">
                {review.highlights.map(item => <Highlight key={item.label} item={item} />)}
            </dl>

            {review.players.length > 0 && <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {review.players.map(player => <article key={player.id} className="space-y-4 rounded-xl border border-slate-700 bg-slate-950/50 p-4">
                    <h3 className="text-lg font-bold text-slate-100">{player.name}</h3>
                    {player.badge && <div className="rounded-lg border border-blue-800 bg-blue-950/60 px-3 py-2">
                        <p className="font-semibold text-blue-200">{player.badge.title}</p>
                        <p className="text-sm text-slate-300">{player.badge.detail}</p>
                    </div>}
                    <dl className="grid grid-cols-3 gap-2 text-sm">
                        <div><dt className="text-slate-400">Pick Record</dt><dd className="font-semibold tabular-nums text-slate-100">{player.record}</dd></div>
                        <div><dt className="text-slate-400">Win Rate</dt><dd className="font-semibold tabular-nums text-slate-100">{player.rate}</dd></div>
                        <div><dt className="text-slate-400">Best Win Streak</dt><dd className="font-semibold tabular-nums text-slate-100">{player.winStreak}</dd></div>
                    </dl>
                </article>)}
            </div>}
        </details>
    </section>;
}

function Highlight({ item }: { item: SeasonReview["highlights"][number] }) {
    return <div className="min-w-0 space-y-1 bg-slate-900 p-4">
        <dt className="flex items-center gap-2 text-sm font-medium text-slate-400">
            {item.emoji && <span aria-hidden="true" className="shrink-0 text-lg leading-none">{item.emoji}</span>}
            {item.label}
        </dt>
        <dd className="wrap-break-word font-semibold text-slate-100">{item.value}</dd>
        {item.detail && <dd className="wrap-break-word text-sm text-slate-400">{item.detail}</dd>}
    </div>;
}
