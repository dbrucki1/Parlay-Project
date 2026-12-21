"use server";

import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { revalidatePath } from "next/cache";
import { isMissingNflScheduleColumn } from "@/lib/nfl-schedule-schema";

export async function deleteGame(formData: FormData) {
    const id = formData.get("id")?.toString();
    if (!id) throw new Error("Missing game id");

    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User not authenticated");

    const loadGame = (includeSchedule: boolean) => supabase
        .from("parlays")
        .select<string>(includeSchedule ? "title, game_date, schedule_game_id" : "title, game_date")
        .eq("id", id)
        .single()
        .overrideTypes<{ title: string | null; game_date: string; schedule_game_id?: string | null }, { merge: false }>();
    const firstLoad = await loadGame(true);
    const { data: game, error: gameError } = isMissingNflScheduleColumn(firstLoad.error) ? await loadGame(false) : firstLoad;

    if (gameError) throw gameError;

    const { error: dismissalError } = await supabase
        .from("dismissed_games")
        .upsert({
            title: game.title,
            game_date: game.game_date,
            ...(game.schedule_game_id ? { schedule_game_id: game.schedule_game_id } : {}),
            dismissed_by: user.id,
            dismissed_at: new Date().toISOString()
        });

    if (dismissalError) throw dismissalError;

    const { error } = await supabase
        .from("parlays")
        .delete()
        .eq("id", id);

    if (error) throw error;
    revalidatePath("/dashboard");
    revalidatePath("/bad-beats");
}

export async function promoteGame(formData: FormData) {
    const id = formData.get("id")?.toString();
    if (!id) throw new Error("Missing game id");

    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User not authenticated");

    const promote = () => supabase
        .from("parlays")
        .update({ status: "open" })
        .eq("id", id)
        .eq("status", "upcoming");

    const result = await promote().eq("schedule_hidden", false);
    const { error } = isMissingNflScheduleColumn(result.error) ? await promote() : result;
    if (error) throw error;
    revalidatePath("/dashboard");
}

export async function completeGame(
    formData: FormData
) {

    const supabase = await getSupabaseServerClient();
    const id = formData.get("id")?.toString();

    if (!id) {
        throw new Error("Missing game id");
    }

    const {
        data: { user }
    } = await supabase.auth.getUser();

    if (!user) {
        throw new Error("User not authenticated");
    }

    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id")
        .eq("id", user.id)
        .maybeSingle();

    if (profileError || !profile) {
        throw new Error("Only game participants can complete games");
    }

    const admin = getSupabaseAdminClient();
    const { data: parlay, error: parlayError } = await admin
        .from("parlays")
        .select("status, total_odds")
        .eq("id", id)
        .single();

    if (parlayError) {
        throw parlayError;
    }

    if (parlay.status !== "locked") {
        throw new Error("Only locked games can be completed");
    }

    if (parlay.total_odds === null) {
        throw new Error("Enter total odds before completing the game");
    }

    const { data: picks, error: picksError } = await admin
        .from("picks")
        .select("id, result")
        .eq("parlay_id", id);

    if (picksError) {
        throw picksError;
    }

    if (!picks?.length || picks.some(pick => !pick.result)) {
        throw new Error("Enter a result for every pick before completing the game");
    }

    const result = picks.some(pick => pick.result === "loss")
        ? "loss"
        : picks.some(pick => pick.result === "win")
            ? "win"
            : "push";

    const losingPicks = picks.filter(pick => pick.result === "loss");
    const killerPickId = losingPicks.length === 1 ? losingPicks[0].id : null;

    // Recalculate every flag so correcting results before completion cannot
    // leave a stale parlay killer on another pick.
    const killerUpdates = await Promise.all(
        picks.map(pick =>
            admin
                .from("picks")
                .update({ parlay_killer: pick.id === killerPickId })
                .eq("id", pick.id)
        )
    );

    const killerUpdateError = killerUpdates.find(update => update.error)?.error;
    if (killerUpdateError) {
        throw killerUpdateError;
    }

    const { error } = await admin
        .from("parlays")
        .update({ status: "complete", result })
        .eq("id", id);

    if (error) {
        throw error;
    }

    revalidatePath("/dashboard");
}
