"use server";

import { revalidatePath } from "next/cache";
import { APP_REQUEST_LIMIT, isAppRequestsTableMissing } from "@/lib/app-requests";
import { getSupabaseServerClient } from "@/lib/supabase-server";

async function getRequestSession() {
    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    return user && !user.is_anonymous ? { supabase, user } : null;
}

export async function createAppRequest(formData: FormData): Promise<{ error?: string }> {
    const input = formData.get("explanation");
    const explanation = typeof input === "string" ? input.trim() : "";
    if (!explanation || explanation.length > APP_REQUEST_LIMIT) {
        return { error: "Enter a request of up to " + APP_REQUEST_LIMIT + " characters." };
    }

    const session = await getRequestSession();
    if (!session) return { error: "Sign in to submit an app request." };

    const { error } = await session.supabase.from("app_requests").insert({
        created_by: session.user.id,
        explanation
    });
    if (isAppRequestsTableMissing(error)) return { error: "App Requests is awaiting database setup." };
    if (error?.code === "42501") return { error: "A group profile is required to submit a request." };
    if (error) return { error: "The request could not be saved. Please try again." };

    revalidatePath("/app-requests");
    return {};
}

export async function advanceAppRequest(_state: { error?: string }, formData: FormData): Promise<{ error?: string }> {
    const id = formData.get("requestId");
    const status = formData.get("status");
    if (typeof id !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ||
        (status !== "approved" && status !== "deployed")) {
        return { error: "This status change could not be applied." };
    }

    const session = await getRequestSession();
    if (!session) return { error: "Sign in to update a request." };

    const previousStatus = status === "approved" ? "submitted" : "approved";
    const { data, error } = await session.supabase.from("app_requests")
        .update({ status }).eq("id", id).eq("status", previousStatus).select("id").maybeSingle();
    if (isAppRequestsTableMissing(error)) return { error: "App Requests is awaiting database setup." };
    if (error || !data) return { error: "The request could not be updated. Refresh and check its current status." };

    revalidatePath("/app-requests");
    return {};
}
