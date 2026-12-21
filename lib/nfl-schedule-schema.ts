export function isMissingNflScheduleColumn(error?: { code: string; message: string } | null) {
    return (error?.code === "42703" || error?.code === "PGRST204") &&
        /\bschedule_(?:game_id|hidden|notice|kickoff_override)\b/.test(error.message);
}
