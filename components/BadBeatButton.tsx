"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { submitBadBeat } from "@/app/actions/bad-beats";
import { BAD_BEAT_NOTE_LIMIT } from "@/lib/bad-beats";

export default function BadBeatButton({ pickId, selection }: { pickId: string; selection: string }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const form = useRef<HTMLFormElement>(null);
    const titleId = useId();
    const explanationId = useId();
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    function open() {
        form.current?.reset();
        setError("");
        dialog.current?.showModal();
    }

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            const result = await submitBadBeat(new FormData(event.currentTarget));
            if (result.error) setError(result.error);
            else dialog.current?.close();
        } catch {
            setError("The bad beat could not be saved. Please try again.");
        } finally {
            setSaving(false);
        }
    }

    return <>
        <button type="button" onClick={open}
            className="ml-auto rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20">
            Bad Beat
        </button>
        <dialog ref={dialog} aria-labelledby={titleId}
            onCancel={event => { if (saving) event.preventDefault(); }}
            className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-0 text-slate-200 shadow-2xl backdrop:bg-slate-950/80">
            <form ref={form} onSubmit={save} className="space-y-4 p-5 sm:p-6">
                <header>
                    <h2 id={titleId} className="text-xl font-bold text-slate-100">Report a bad beat</h2>
                    <p className="mt-1 text-sm text-slate-400">{selection}</p>
                </header>
                <input type="hidden" name="pickId" value={pickId} />
                <div>
                    <label htmlFor={explanationId} className="block text-sm font-semibold text-slate-200">
                        Why was it a bad beat?
                    </label>
                    <textarea id={explanationId} name="explanation" rows={4} required
                        maxLength={BAD_BEAT_NOTE_LIMIT} disabled={saving}
                        className="mt-2 block w-full resize-y rounded-md border border-slate-600 bg-slate-950 p-3 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => dialog.current?.close()} disabled={saving}
                        className="rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-600 disabled:opacity-60">
                        Cancel
                    </button>
                    <button type="submit" disabled={saving}
                        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60">
                        {saving ? "Submitting…" : "Submit"}
                    </button>
                </div>
            </form>
        </dialog>
    </>;
}
