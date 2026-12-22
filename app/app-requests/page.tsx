import { redirect } from "next/navigation";
import AppRequestsBoard from "@/components/AppRequestsBoard";
import { groupAppRequests, isAppRequestsTableMissing, type AppRequest } from "@/lib/app-requests";
import { getSupabaseServerClient } from "@/lib/supabase-server";

export default async function AppRequestsPage() {
    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.is_anonymous) redirect("/login");

    const profile = await supabase.from("profiles").select("id").eq("id", user.id).maybeSingle();

    let message = "";
    const requests: AppRequest[] = [];
    if (profile.error) {
        console.error("Error loading App Requests profile:", profile.error);
        message = "App Requests could not be loaded. Please try again later.";
    } else if (!profile.data) {
        message = "A group profile is required to use App Requests.";
    } else {
        const pageSize = 250;
        let after: string | undefined;
        for (;;) {
            let query = supabase.from("app_requests")
                .select("id, explanation, status, created_at, deployed_at, creator:profiles(display_name)")
                .order("id").limit(pageSize);
            if (after) query = query.gt("id", after);
            const { data, error } = await query.overrideTypes<AppRequest[], { merge: false }>();
            if (error) {
                if (isAppRequestsTableMissing(error)) message = "App Requests is awaiting database setup.";
                else {
                    console.error("Error loading App Requests:", error);
                    message = "App Requests could not be loaded. Please try again later.";
                }
                break;
            }
            requests.push(...data);
            if (data.length < pageSize) break;
            after = data[data.length - 1].id;
        }
    }

    return <div className="space-y-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-100">App Requests</h1>
        {message ? <p role="alert" className="text-slate-300">{message}</p> :
            <AppRequestsBoard groups={groupAppRequests(requests)} />}
    </div>;
}
