import { TEAM_ABBREVIATIONS } from "./prime-time-schedule";

const nicknames = new Map(Object.entries(TEAM_ABBREVIATIONS).map(([name, code]) => [name.toUpperCase(), code]));
const codes = new Set(nicknames.values());
const aliases = new Map([["LA", "LAR"], ["AZ", "ARI"], ["JAC", "JAX"], ["WSH", "WAS"]]);

export function nflTeamCode(name?: string | null) {
    const label = name?.trim().toUpperCase();
    if (!label) return;
    if (codes.has(label)) return label;
    return aliases.get(label) ?? nicknames.get(label.split(/\s+/).at(-1) ?? "");
}

export function nflMatchup(title?: string | null) {
    const teams = title?.trim().split(/\s+(?:vs\.?|at)\s+|\s*@\s*/i).map(nflTeamCode);
    if (teams?.length !== 2) return;
    const [away, home] = teams;
    if (away && home && away !== home) return [away, home] as const;
}
