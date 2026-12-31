"use server";

import { getSupabaseServerClient } from "@/lib/supabase-server";
import { revalidatePath } from "next/cache";
import {
    betTypeNeedsPlayer,
    betTypeNeedsTeam,
    isBetType,
    matchupTeams
} from "@/lib/pick-fields";
import { sendGameLockedEmails } from "@/lib/game-lock-email";
import { isValidAmericanOdds } from "@/lib/odds";

export type SavePickResult = { error?: string; success?: true };

export async function savePick(formData: FormData) {
    const parlayId = formData.get("parlayId")?.toString();
    const selection = formData.get("selection")?.toString().trim();
    const oddsString = formData.get("odds")?.toString().trim();
    const betTypeValue = formData.get("betType")?.toString().trim() ?? "";
    const playerNameValue = formData.get("playerName")?.toString().trim() ?? "";
    const teamNameValue = formData.get("teamName")?.toString().trim().toUpperCase() ?? "";
    const requestedTargetUserId = formData.get("targetUserId")?.toString();
    const odds = Number(oddsString);

    if (!parlayId || !selection || !oddsString) {
        return { error: "Enter a pick and its odds." } satisfies SavePickResult;
    }

    if (!/^[+-]?\d+$/.test(oddsString) || !Number.isSafeInteger(odds)) {
        return { error: "Odds must be a whole number, optionally starting with + or -." } satisfies SavePickResult;
    }

    if (odds < -2147483648 || odds > 2147483647) {
        return { error: "Odds are outside the supported range." } satisfies SavePickResult;
    }

    if (!isValidAmericanOdds(odds)) {
        return { error: "American odds must be -100 or lower, or +100 or higher." } satisfies SavePickResult;
    }

    if (!isBetType(betTypeValue)) {
        return { error: "Select a valid type of bet." } satisfies SavePickResult;
    }

    if (betTypeNeedsPlayer(betTypeValue) && !playerNameValue) {
        return { error: "Enter the player this pick is about." } satisfies SavePickResult;
    }

    if (betTypeNeedsTeam(betTypeValue) && !teamNameValue) {
        return { error: "Select the team this pick is about." } satisfies SavePickResult;
    }

    if (selection.length > 250 || playerNameValue.length > 100 || teamNameValue.length > 10) {
        return { error: "One or more pick details are too long." } satisfies SavePickResult;
    }

    const supabase = await getSupabaseServerClient();
    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
        return { error: "Your session has expired. Please sign in again." } satisfies SavePickResult;
    }

    const { data: parlay, error: parlayError } =
        await supabase
            .from("parlays")
            .select("status, created_by, title")
            .eq("id", parlayId)
            .single();


    if (parlayError) {
        console.error("Error finding parlay:", parlayError);
        return { error: "Unable to find this parlay. Refresh the page and try again." } satisfies SavePickResult;
    }
    if (parlay.status !== "open") {
        return { error: "This game is locked." } satisfies SavePickResult;
    }

    const teams = matchupTeams(parlay.title ?? "");
    if (teamNameValue && teams.length && !teams.includes(teamNameValue)) {
        return { error: "Select one of the teams playing in this game." } satisfies SavePickResult;
    }

    const pickDetails = {
        selection,
        odds,
        bet_type: betTypeValue,
        player_name: betTypeNeedsPlayer(betTypeValue) ? playerNameValue : null,
        team_name: betTypeNeedsTeam(betTypeValue) ? teamNameValue : null
    };

    const targetUserId = requestedTargetUserId || user.id;
    if (targetUserId !== user.id && parlay.created_by !== user.id) {
        return { error: "Only the game creator can manage other users' picks." } satisfies SavePickResult;
    }
    
    // Check if this user already has a pick for this parlay
    const { data: existingPick, error: existingError } = await supabase
        .from("picks")
        .select("id, is_locked")
        .eq("parlay_id", parlayId)
        .eq("user_id", targetUserId)
        .maybeSingle();

    if (existingError) {
        console.error("Error finding existing pick:", existingError);
        return { error: "Unable to check your existing pick. Please try again." } satisfies SavePickResult;
    }

    if (existingPick?.is_locked) {
        return { error: "This pick has been locked and can no longer be edited." } satisfies SavePickResult;
    }

    if (existingPick) {
        // Update existing pick
        const { data: updated, error } = await supabase
            .from("picks")
            .update(pickDetails)
            .eq("id", existingPick.id)
            .eq("is_locked", false)
            .select("id")
            .maybeSingle();

        if (error) {
            console.error("Error updating pick:", error);
            return { error: "Unable to update this pick. Please try again." } satisfies SavePickResult;
        }
        if (!updated) return { error: "This pick changed. Refresh the game and try again." } satisfies SavePickResult;
    } else {
        // Create new pick
        const { error } = await supabase
            .from("picks")
            .insert({
                parlay_id: parlayId,
                user_id: targetUserId,
                ...pickDetails,
                // A pending pick has no result yet. Explicitly use NULL instead of
                // the database default, which does not satisfy picks_result_check.
                result: null
            });

        if (error) {
            console.error("Error creating pick:", error);
            return { error: "Unable to save this pick. Please try again." } satisfies SavePickResult;
        }
    }

    // Refresh the dashboard so the updated pick appears immediately
    revalidatePath("/dashboard");
    return { success: true } satisfies SavePickResult;
}

type OddsChange = { pick_id: string; odds: number; previous_odds: number };

async function updateOpenGame(
    supabase: Awaited<ReturnType<typeof getSupabaseServerClient>>,
    parlayId: string | null,
    changes: OddsChange[],
    lockPickId: string | null
) {
    const { data: lockedGameId, error } = await supabase.rpc("update_open_game_picks", {
        p_parlay_id: parlayId,
        p_pick_odds: changes,
        p_lock_pick_id: lockPickId
    });
    if (error) {
        if (error.code === "40001") revalidatePath("/dashboard");
        if (["P0001", "42501", "22023", "40001"].includes(error.code)) return error.message;
        if (error.code === "PGRST202") return "The new database migration is needed to update odds or lock picks.";
        console.error("Unable to update open game picks:", error);
        return "The changes could not be saved. Please try again.";
    }
    if (typeof lockedGameId === "string") {
        try {
            await sendGameLockedEmails(lockedGameId);
        } catch (emailError) {
            console.error("Game locked, but notification email failed:", emailError);
        }
    }
    revalidatePath("/dashboard");
}

export async function lockPick(formData: FormData) {
    const pickId = formData.get("pickId")?.toString();
    if (!pickId) throw new Error("Missing pick id");

    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.is_anonymous) throw new Error("User not authenticated");

    const error = await updateOpenGame(supabase, null, [], pickId);
    if (error) throw new Error(error);
}

function readOddsInteger(field: FormDataEntryValue | null) {
    if (typeof field !== "string" || !/^[+-]?\d+$/.test(field.trim())) return null;
    const value = Number(field);
    return value >= -2147483648 && value <= 2147483647 ? value : null;
}

export async function savePickOdds(formData: FormData): Promise<SavePickResult> {
    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.is_anonymous) return { error: "Sign in to update leg odds." };

    const parlayId = formData.get("parlayId");
    const lockPickId = formData.get("lockPickId");
    const pickIds = formData.getAll("oddsPickId");
    if (typeof parlayId !== "string" || !parlayId || (lockPickId !== null && typeof lockPickId !== "string") ||
        !pickIds.length || new Set(pickIds).size !== pickIds.length) {
        return { error: "Refresh the game and try again." };
    }

    const changes: OddsChange[] = [];
    for (const id of pickIds) {
        const odds = readOddsInteger(formData.get("odds-" + id));
        const previousOdds = readOddsInteger(formData.get("previousOdds-" + id));
        if (typeof id !== "string" || odds === null || previousOdds === null || !isValidAmericanOdds(odds)) {
            return { error: "Enter valid American odds for every leg, such as +150 or -110." };
        }
        if (lockPickId || odds !== previousOdds) changes.push({ pick_id: id, odds, previous_odds: previousOdds });
    }
    if (!changes.length) return { success: true };

    const error = await updateOpenGame(supabase, parlayId, changes, lockPickId);
    return error ? { error } : { success: true };
}
