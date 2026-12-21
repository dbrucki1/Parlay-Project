"use server";

import { revalidatePath } from "next/cache";
import { BAD_BEAT_NOTE_LIMIT, isBadBeatsTableMissing } from "@/lib/bad-beats";
import { getSupabaseServerClient } from "@/lib/supabase-server";

export async function submitBadBeat(formData: FormData): Promise<{ error?: string }> {
    const pickId = formData.get("pickId");
    const explanation = formData.get("explanation");
    if (typeof pickId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(pickId)) {
        return { error: "This pick could not be found." };
    }
    if (typeof explanation !== "string" || !explanation.trim() || explanation.trim().length > BAD_BEAT_NOTE_LIMIT) {
        return { error: "Enter an explanation of up to " + BAD_BEAT_NOTE_LIMIT + " characters." };
    }

    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.is_anonymous) return { error: "Sign in to report a bad beat." };

    const { error } = await supabase.from("bad_beats").insert({
        pick_id: pickId,
        submitted_by: user.id,
        explanation: explanation.trim()
    });
    if (error?.code === "23505") return { error: "This leg already has a Bad Beat entry." };
    if (error?.code === "42501" || error?.code === "23503") {
        return { error: "Only group participants can report the sole losing leg of a completed game." };
    }
    if (isBadBeatsTableMissing(error)) return { error: "Bad Beats is awaiting database setup." };
    if (error) return { error: "The bad beat could not be saved. Please try again." };

    revalidatePath("/dashboard");
    revalidatePath("/bad-beats");
    return {};
}
