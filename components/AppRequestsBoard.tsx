"use client";

import { useActionState, useState, type FormEvent } from "react";
import { advanceAppRequest, createAppRequest } from "@/app/actions/app-requests";
import { APP_REQUEST_LIMIT, APP_REQUEST_STATUSES, type AppRequest, type AppRequestStatus } from "@/lib/app-requests";
import { GAME_TIME_ZONE } from "@/lib/game-time";

const sections = {
    submitted: { title: "Submitted", empty: "No submitted requests." },
    approved: { title: "Approved", empty: "No approved requests." },
    deployed: { title: "Deployed", empty: "No deployed requests." }
};
const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: GAME_TIME_ZONE });

export default function AppRequestsBoard({ groups }: {
    groups: Record<AppRequestStatus, AppRequest[]>;
}) {
    const [explanation, setExplanation] = useState("");
    const [message, setMessage] = useState<{ error?: string; success?: boolean }>({});
    const [saving, setSaving] = useState(false);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setMessage({});
        try {
            const result = await createAppRequest(new FormData(event.currentTarget));
            if (result.error) setMessage(result);
            else {
                setExplanation("");
                setMessage({ success: true });
            }
        } catch {
            setMessage({ error: "The request could not be saved. Please try again." });
        } finally {
            setSaving(false);
        }
    }

    return <>
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-5">
            <label htmlFor="request-explanation" className="block font-semibold text-slate-100">
                What would you like to see in the app?
            </label>
            <textarea id="request-explanation" name="explanation" rows={3} required maxLength={APP_REQUEST_LIMIT}
                value={explanation} onChange={event => setExplanation(event.target.value)} disabled={saving}
                className="block w-full resize-y rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <div className="flex flex-wrap items-center justify-between gap-3">
                <button type="submit" disabled={saving || !explanation.trim()}
                    className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60">
                    {saving ? "Submitting…" : "Submit request"}
                </button>
                {message.error && <p role="alert" className="text-sm text-red-300">{message.error}</p>}
                {message.success && <p role="status" className="text-sm text-emerald-300">Request submitted.</p>}
            </div>
        </form>

        <div className="space-y-6">
            {APP_REQUEST_STATUSES.map(status => <section key={status} aria-labelledby={`requests-${status}`}>
                <h2 id={`requests-${status}`} className="mb-3 text-xl font-bold text-slate-100">{sections[status].title}</h2>
                {groups[status].length ? <ul className="space-y-3">
                    {groups[status].map(request => <li key={request.id}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-4">
                        <p className="whitespace-pre-wrap break-words leading-relaxed text-slate-100">{request.explanation}</p>
                        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-400">
                                <span className="font-semibold text-slate-200">{request.creator?.display_name ?? "Former member"}</span>
                                <time dateTime={request.created_at}>Submitted {dateFormat.format(new Date(request.created_at))}</time>
                                {request.deployed_at && <time dateTime={request.deployed_at} className="text-emerald-300">
                                    Deployed {dateFormat.format(new Date(request.deployed_at))}
                                </time>}
                            </div>
                            {status !== "deployed" && <AdvanceRequestButton id={request.id}
                                status={status === "submitted" ? "approved" : "deployed"} />}
                        </div>
                    </li>)}
                </ul> : <p className="rounded-lg border border-dashed border-slate-700 px-5 py-4 text-sm text-slate-400">{sections[status].empty}</p>}
            </section>)}
        </div>
    </>;
}

function AdvanceRequestButton({ id, status }: { id: string; status: "approved" | "deployed" }) {
    const [result, action, pending] = useActionState(advanceAppRequest, {});
    return <form action={action} className="space-y-1">
        <input type="hidden" name="requestId" value={id} />
        <input type="hidden" name="status" value={status} />
        <button type="submit" disabled={pending}
            className="rounded-md border border-slate-600 bg-slate-800 px-3 py-1.5 text-sm font-semibold text-slate-100 hover:border-blue-400 hover:text-blue-200 disabled:opacity-60">
            {pending ? "Saving…" : status === "approved" ? "Approve" : "Mark deployed"}
        </button>
        {result.error && <p role="alert" className="text-sm text-red-300">{result.error}</p>}
    </form>;
}
