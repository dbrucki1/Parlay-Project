export const APP_REQUEST_LIMIT = 2000;
export const APP_REQUEST_STATUSES = ["submitted", "approved", "deployed"] as const;
export type AppRequestStatus = (typeof APP_REQUEST_STATUSES)[number];

export type AppRequest = {
    id: string;
    explanation: string;
    status: AppRequestStatus;
    created_at: string;
    deployed_at: string | null;
    creator: { display_name: string } | null;
};

export function isAppRequestsTableMissing(error: { code: string; message: string } | null) {
    return (error?.code === "42P01" || error?.code === "PGRST205") &&
        /\bapp_requests\b/.test(error.message);
}

export function groupAppRequests(requests: AppRequest[]) {
    const groups: Record<AppRequestStatus, AppRequest[]> = { submitted: [], approved: [], deployed: [] };
    for (const request of requests) groups[request.status].push(request);

    const oldestFirst = (a: AppRequest, b: AppRequest) =>
        Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id);
    groups.submitted.sort(oldestFirst);
    groups.approved.sort(oldestFirst);
    groups.deployed.sort((a, b) =>
        Date.parse(b.deployed_at ?? b.created_at) - Date.parse(a.deployed_at ?? a.created_at) || oldestFirst(a, b)
    );
    return groups;
}
