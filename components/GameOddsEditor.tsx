"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { savePickOdds } from "@/app/actions/picks";
import { formatAmericanOdds } from "@/lib/odds";
import type { Parlay, Profile } from "@/lib/types";

export default function GameOddsEditor({ parlay, profiles, finalPickId }: {
    parlay: Parlay;
    profiles: Profile[];
    finalPickId?: string;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const [picks, setPicks] = useState<Parlay["picks"] | null>(null);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (picks && dialog.current && !dialog.current.open) dialog.current.showModal();
    }, [picks]);

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (finalPickId && submitter?.getAttribute("value") === "lock") form.set("lockPickId", finalPickId);

        setSaving(true);
        setError("");
        try {
            const result = await savePickOdds(form);
            if (result.error) setError(result.error);
            else dialog.current?.close();
        } catch {
            setError("The changes could not be saved. Please try again.");
        } finally {
            setSaving(false);
        }
    }

    return <>
        <button type="button" onClick={() => { setError(""); setPicks(parlay.picks); }}
            className="rounded-md border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-sm font-semibold text-blue-200 hover:bg-blue-500/20">
            {finalPickId ? "Review Odds & Lock" : "Edit Leg Odds"}
        </button>
        <dialog ref={dialog} aria-labelledby={titleId} onClose={() => setPicks(null)}
            onCancel={event => { if (saving) event.preventDefault(); }}
            className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl rounded-xl border border-slate-700 bg-slate-900 p-0 text-slate-200 shadow-2xl backdrop:bg-slate-950/80">
            {picks && <form onSubmit={save} className="space-y-4 p-5 sm:p-6">
                <header>
                    <h2 id={titleId} className="text-xl font-bold text-slate-100">Edit Leg Odds</h2>
                    <p className="mt-1 text-sm text-slate-400">{parlay.title}</p>
                    {finalPickId && <p className="mt-2 text-sm text-slate-300">Review each leg’s odds before locking your pick.</p>}
                </header>
                <input type="hidden" name="parlayId" value={parlay.id} />
                <div className="space-y-2">
                    {picks.map(pick => {
                        const name = profiles.find(profile => profile.id === pick.user_id)?.display_name ?? "Player";
                        return <div key={pick.id} className="flex items-center justify-between gap-4 rounded-lg border border-slate-700 bg-slate-950/40 p-3">
                            <div className="min-w-0">
                                <p className="font-semibold text-slate-100">{name}</p>
                                <p className="wrap-break-word text-sm text-slate-400">{pick.selection}</p>
                            </div>
                            <input type="hidden" name="oddsPickId" value={pick.id} />
                            <input type="hidden" name={"previousOdds-" + pick.id} value={pick.odds} />
                            <input type="text" name={"odds-" + pick.id} aria-label={"Leg odds for " + name}
                                defaultValue={formatAmericanOdds(pick.odds)} disabled={saving} required maxLength={11} autoComplete="off"
                                className="w-24 shrink-0 rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-right text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                        </div>;
                    })}
                </div>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" disabled={saving} onClick={() => dialog.current?.close()}
                        className="rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-600 disabled:opacity-60">
                        Cancel
                    </button>
                    <button type="submit" disabled={saving}
                        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60">
                        {saving ? "Saving…" : "Save Odds"}
                    </button>
                    {finalPickId && <button type="submit" value="lock" disabled={saving}
                        className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-60">
                        Save Odds &amp; Lock My Pick
                    </button>}
                </div>
            </form>}
        </dialog>
    </>;
}
