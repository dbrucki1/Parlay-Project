import { revalidatePath } from "next/cache";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { isCronAuthorized } from "@/lib/cron-auth";
import { loadNflSchedule } from "@/lib/nfl-schedule";
import { planNflSchedule, scheduleSeason } from "@/lib/nfl-schedule-sync";
import { isMissingNflScheduleColumn } from "@/lib/nfl-schedule-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const headers = { "Cache-Control": "private, no-store" };

async function syncSchedule(request: Request, dryRun: boolean) {
    const secret = process.env.CRON_SECRET;
    if (!secret) return Response.json({ error: "Schedule cron is not configured." }, { headers, status: 503 });
    if (!isCronAuthorized(request, secret)) return Response.json({ error: "Unauthorized." }, { headers, status: 401 });
    if (!dryRun && process.env.NFL_SCHEDULE_SYNC_ENABLED !== "true") {
        return Response.json({ enabled: false }, { headers });
    }

    const now = new Date();
    const season = scheduleSeason(now);
    const seasonStart = season + "-03-01";
    const seasonEnd = (season + 1) + "-03-01";
    try {
        const games = await loadNflSchedule(season);
        const db = getSupabaseAdminClient();
        const pageSize = 250;
        const rows = [];
        const dismissals = [];
        for (let offset = 0; ; offset += pageSize) {
            const [parlays, dismissed] = await Promise.all([
                db.from("parlays").select(
                    "id,title,game_date,starts_at,status,notes,schedule_game_id,schedule_hidden,schedule_notice,schedule_kickoff_override,picks(id)"
                ).gte("game_date", seasonStart).lt("game_date", seasonEnd).order("id").range(offset, offset + pageSize - 1),
                db.from("dismissed_games").select("title,game_date,schedule_game_id")
                    .gte("game_date", seasonStart).lt("game_date", seasonEnd).order("game_date").order("title").range(offset, offset + pageSize - 1)
            ]);
            if (isMissingNflScheduleColumn(parlays.error) || isMissingNflScheduleColumn(dismissed.error)) {
                return Response.json({ error: "Apply the NFL schedule sync migration before running this endpoint." }, { headers, status: 503 });
            }
            if (parlays.error || dismissed.error) throw parlays.error ?? dismissed.error;
            rows.push(...parlays.data);
            dismissals.push(...dismissed.data);
            if (parlays.data.length < pageSize && dismissed.data.length < pageSize) break;
        }
        const plan = planNflSchedule(games, rows, dismissals, now);
        const planned = plan.inserts.length + plan.updates.length;
        let applied = 0;
        if (!dryRun && planned) {
            const { data, error } = await db.rpc("apply_nfl_schedule_changes", {
                p_inserts: plan.inserts, p_updates: plan.updates
            });
            if (error) throw error;
            applied = data;
            if (applied) revalidatePath("/dashboard");
        }
        return Response.json({ season, dryRun, planned, applied, changes: plan.preview }, { headers });
    } catch (error) {
        console.error("NFL schedule sync failed:", error instanceof Error ? error.message : "Database request failed");
        return Response.json({ error: "NFL schedule sync failed." }, { headers, status: 503 });
    }
}

export function GET(request: Request) {
    return syncSchedule(request, true);
}

export function POST(request: Request) {
    return syncSchedule(request, new URL(request.url).searchParams.get("dryRun") === "true");
}
