export interface Profile {
    id: string;
    display_name: string;
}

export interface Pick {
    id: string;
    user_id: string;
    selection: string;
    player_name?: string | null;
    bet_type?: string | null;
    team_name?: string | null;
    odds: number;
    is_locked?: boolean;
    parlay_killer?: boolean;

    result?: string;
    notes?: string;
}

export interface Parlay {
    id: string;
    title: string;
    game_date: string;
    starts_at?: string | null;
    status: string;
    created_by: string | null;
    total_odds?: number | null;
    notes?: string | null;
    season?: number | null;
    week?: number | null;
    primetime_type?: "MNF" | "TNF" | "SNF" | "special";
    schedule_notice?: string | null;

    picks: Pick[];
}
