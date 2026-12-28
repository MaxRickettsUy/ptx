export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      blacklist: {
        Row: {
          athlete_id: string
          created_at: string
          id: string
          notes: string | null
          player_name: string
          player_position: string | null
          sport: string
          team_abbr: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          id?: string
          notes?: string | null
          player_name: string
          player_position?: string | null
          sport: string
          team_abbr: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          player_name?: string
          player_position?: string | null
          sport?: string
          team_abbr?: string
        }
        Relationships: []
      }
      defense_allowed: {
        Row: {
          created_at: string
          defense: string
          event_id: string
          ints: number
          offense: string
          pass_att: number
          pass_cmp: number
          pass_td: number
          pass_yds: number
          position: string
          rec_td: number
          rec_yds: number
          receptions: number
          rush_att: number
          rush_td: number
          rush_yds: number
          targets: number
          week: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          defense: string
          event_id: string
          ints?: number
          offense: string
          pass_att?: number
          pass_cmp?: number
          pass_td?: number
          pass_yds?: number
          position: string
          rec_td?: number
          rec_yds?: number
          receptions?: number
          rush_att?: number
          rush_td?: number
          rush_yds?: number
          targets?: number
          week: number
        }
        Update: {
          created_at?: string
          defense?: string
          event_id?: string
          ints?: number
          offense?: string
          pass_att?: number
          pass_cmp?: number
          pass_td?: number
          pass_yds?: number
          position?: string
          rec_td?: number
          rec_yds?: number
          receptions?: number
          rush_att?: number
          rush_td?: number
          rush_yds?: number
          targets?: number
          week?: number
        }
        Relationships: []
      }
      draft_picks: {
        Row: {
          athlete_id: string | null
          created_at: string
          id: string
          league_id: string
          pick: number
          player_name: string
          player_position: string
          round: number
          season: number
          team_abbr: string
        }
        ComputedFields: never
        Insert: {
          athlete_id?: string | null
          created_at?: string
          id?: string
          league_id: string
          pick: number
          player_name: string
          player_position: string
          round: number
          season: number
          team_abbr: string
        }
        Update: {
          athlete_id?: string | null
          created_at?: string
          id?: string
          league_id?: string
          pick?: number
          player_name?: string
          player_position?: string
          round?: number
          season?: number
          team_abbr?: string
        }
        Relationships: [
          {
            foreignKeyName: "draft_picks_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      draft_verdicts: {
        Row: {
          athlete_id: string
          created_at: string
          id: string
          maybe: boolean
          notes: string | null
          player_name: string
          player_position: string | null
          season: number
          team_abbr: string
          verdict: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          id?: string
          maybe?: boolean
          notes?: string | null
          player_name: string
          player_position?: string | null
          season: number
          team_abbr: string
          verdict: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          id?: string
          maybe?: boolean
          notes?: string | null
          player_name?: string
          player_position?: string | null
          season?: number
          team_abbr?: string
          verdict?: string
        }
        Relationships: []
      }
      game_totals: {
        Row: {
          closed: boolean
          event_id: string
          over_under: number
          provider: string | null
          sport: string
          spread: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closed?: boolean
          event_id: string
          over_under: number
          provider?: string | null
          sport: string
          spread?: number | null
          updated_at?: string
        }
        Update: {
          closed?: boolean
          event_id?: string
          over_under?: number
          provider?: string | null
          sport?: string
          spread?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      leagues: {
        Row: {
          created_at: string
          id: string
          name: string
          scoring: string
          team_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          scoring: string
          team_name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          scoring?: string
          team_name?: string
        }
        Relationships: []
      }
      legs: {
        Row: {
          athlete_id: string
          created_at: string
          direction: string
          event_id: string
          final_value: number | null
          game_date: string
          game_label: string
          id: string
          line: number
          parlay_id: string
          period: string
          player_name: string
          player_position: string | null
          position_in_parlay: number
          quarter_values: number[] | null
          result: string | null
          sport: string
          stat: string
          team_abbr: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          direction: string
          event_id: string
          final_value?: number | null
          game_date: string
          game_label: string
          id?: string
          line: number
          parlay_id: string
          period?: string
          player_name: string
          player_position?: string | null
          position_in_parlay?: number
          quarter_values?: number[] | null
          result?: string | null
          sport?: string
          stat: string
          team_abbr?: string | null
          voided_at?: string | null
        }
        Update: {
          athlete_id?: string
          created_at?: string
          direction?: string
          event_id?: string
          final_value?: number | null
          game_date?: string
          game_label?: string
          id?: string
          line?: number
          parlay_id?: string
          period?: string
          player_name?: string
          player_position?: string | null
          position_in_parlay?: number
          quarter_values?: number[] | null
          result?: string | null
          sport?: string
          stat?: string
          team_abbr?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "legs_parlay_id_fkey"
            columns: ["parlay_id"]
            isOneToOne: false
            referencedRelation: "parlays"
            referencedColumns: ["id"]
          },
        ]
      }
      lineup_players: {
        Row: {
          athlete_id: string | null
          created_at: string
          event_id: string | null
          final_points: number | null
          final_stats: Json | null
          game_date: string | null
          game_label: string | null
          id: string
          lineup_id: string
          player_name: string
          player_position: string | null
          position_in_lineup: number
          side: string
          slot: string
          team_abbr: string
        }
        ComputedFields: never
        Insert: {
          athlete_id?: string | null
          created_at?: string
          event_id?: string | null
          final_points?: number | null
          final_stats?: Json | null
          game_date?: string | null
          game_label?: string | null
          id?: string
          lineup_id: string
          player_name: string
          player_position?: string | null
          position_in_lineup?: number
          side?: string
          slot: string
          team_abbr: string
        }
        Update: {
          athlete_id?: string | null
          created_at?: string
          event_id?: string | null
          final_points?: number | null
          final_stats?: Json | null
          game_date?: string | null
          game_label?: string | null
          id?: string
          lineup_id?: string
          player_name?: string
          player_position?: string | null
          position_in_lineup?: number
          side?: string
          slot?: string
          team_abbr?: string
        }
        Relationships: [
          {
            foreignKeyName: "lineup_players_lineup_id_fkey"
            columns: ["lineup_id"]
            isOneToOne: false
            referencedRelation: "lineups"
            referencedColumns: ["id"]
          },
        ]
      }
      lineups: {
        Row: {
          created_at: string
          id: string
          league_id: string
          notes: string | null
          opponent_name: string | null
          opponent_points: number | null
          points: number | null
          result: string | null
          season: number
          settled_at: string | null
          week: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          league_id: string
          notes?: string | null
          opponent_name?: string | null
          opponent_points?: number | null
          points?: number | null
          result?: string | null
          season: number
          settled_at?: string | null
          week: number
        }
        Update: {
          created_at?: string
          id?: string
          league_id?: string
          notes?: string | null
          opponent_name?: string | null
          opponent_points?: number | null
          points?: number | null
          result?: string | null
          season?: number
          settled_at?: string | null
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "lineups_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      nba_games: {
        Row: {
          away_abbr: string
          away_score: number
          created_at: string
          event_id: string
          game_date: string
          home_abbr: string
          home_score: number
        }
        ComputedFields: never
        Insert: {
          away_abbr: string
          away_score: number
          created_at?: string
          event_id: string
          game_date: string
          home_abbr: string
          home_score: number
        }
        Update: {
          away_abbr?: string
          away_score?: number
          created_at?: string
          event_id?: string
          game_date?: string
          home_abbr?: string
          home_score?: number
        }
        Relationships: []
      }
      nba_player_games: {
        Row: {
          ast: number
          athlete_id: string
          blk: number
          event_id: string
          game_date: string
          minutes: number
          opponent_abbr: string
          player_name: string
          pts: number
          reb: number
          stl: number
          team_abbr: string
          threes: number
          tov: number
        }
        ComputedFields: never
        Insert: {
          ast?: number
          athlete_id: string
          blk?: number
          event_id: string
          game_date: string
          minutes?: number
          opponent_abbr: string
          player_name: string
          pts?: number
          reb?: number
          stl?: number
          team_abbr: string
          threes?: number
          tov?: number
        }
        Update: {
          ast?: number
          athlete_id?: string
          blk?: number
          event_id?: string
          game_date?: string
          minutes?: number
          opponent_abbr?: string
          player_name?: string
          pts?: number
          reb?: number
          stl?: number
          team_abbr?: string
          threes?: number
          tov?: number
        }
        Relationships: [
          {
            foreignKeyName: "nba_player_games_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "nba_games"
            referencedColumns: ["event_id"]
          },
        ]
      }
      nfl_game_facts: {
        Row: {
          away_abbr: string
          created_at: string
          event_id: string
          first_td_athlete_id: string | null
          first_td_player_name: string | null
          first_td_position: string | null
          first_td_team: string | null
          home_abbr: string
          season: number
          week: number
        }
        ComputedFields: never
        Insert: {
          away_abbr: string
          created_at?: string
          event_id: string
          first_td_athlete_id?: string | null
          first_td_player_name?: string | null
          first_td_position?: string | null
          first_td_team?: string | null
          home_abbr: string
          season: number
          week: number
        }
        Update: {
          away_abbr?: string
          created_at?: string
          event_id?: string
          first_td_athlete_id?: string | null
          first_td_player_name?: string | null
          first_td_position?: string | null
          first_td_team?: string | null
          home_abbr?: string
          season?: number
          week?: number
        }
        Relationships: []
      }
      nfl_player_games: {
        Row: {
          athlete_id: string
          event_id: string
          opponent_abbr: string
          pass_td: number
          pass_yds: number
          player_name: string
          position: string
          rec_td: number
          rec_yds: number
          receptions: number
          rush_att: number
          rush_td: number
          rush_yds: number
          targets: number
          team_abbr: string
          week: number
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          event_id: string
          opponent_abbr: string
          pass_td?: number
          pass_yds?: number
          player_name: string
          position: string
          rec_td?: number
          rec_yds?: number
          receptions?: number
          rush_att?: number
          rush_td?: number
          rush_yds?: number
          targets?: number
          team_abbr: string
          week: number
        }
        Update: {
          athlete_id?: string
          event_id?: string
          opponent_abbr?: string
          pass_td?: number
          pass_yds?: number
          player_name?: string
          position?: string
          rec_td?: number
          rec_yds?: number
          receptions?: number
          rush_att?: number
          rush_td?: number
          rush_yds?: number
          targets?: number
          team_abbr?: string
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "nfl_player_games_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "nfl_game_facts"
            referencedColumns: ["event_id"]
          },
        ]
      }
      parlays: {
        Row: {
          by_human: boolean
          created_at: string
          id: string
          is_mock: boolean
          locked_at: string | null
          marked_lost_at: string | null
          model: string | null
          multiplier: number | null
          name: string
          notes: string | null
          odds: number | null
          payout: number | null
          result: string | null
          settled_at: string | null
          wager: number | null
        }
        ComputedFields: never
        Insert: {
          by_human?: boolean
          created_at?: string
          id?: string
          is_mock?: boolean
          locked_at?: string | null
          marked_lost_at?: string | null
          model?: string | null
          multiplier?: number | null
          name: string
          notes?: string | null
          odds?: number | null
          payout?: number | null
          result?: string | null
          settled_at?: string | null
          wager?: number | null
        }
        Update: {
          by_human?: boolean
          created_at?: string
          id?: string
          is_mock?: boolean
          locked_at?: string | null
          marked_lost_at?: string | null
          model?: string | null
          multiplier?: number | null
          name?: string
          notes?: string | null
          odds?: number | null
          payout?: number | null
          result?: string | null
          settled_at?: string | null
          wager?: number | null
        }
        Relationships: []
      }
      predictions: {
        Row: {
          athlete_id: string
          created_at: string
          event_id: string
          id: string
          market: string
          model: string
          note: string | null
          player_name: string
          probability: number
          sources: NonNullable<Json>
          sport: string
          team_abbr: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          event_id: string
          id?: string
          market: string
          model: string
          note?: string | null
          player_name: string
          probability: number
          sources?: NonNullable<Json>
          sport: string
          team_abbr: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          event_id?: string
          id?: string
          market?: string
          model?: string
          note?: string | null
          player_name?: string
          probability?: number
          sources?: NonNullable<Json>
          sport?: string
          team_abbr?: string
        }
        Relationships: []
      }
      research_cards: {
        Row: {
          archived_at: string | null
          candidates: Json
          columns: Json
          created_at: string
          id: string
          metrics: Json
          model: string | null
          pinned: boolean
          rows: Json
          sources: Json
          sport: string
          strategy: string | null
          thesis: string
          title: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          candidates?: Json
          columns?: Json
          created_at?: string
          id?: string
          metrics?: Json
          model?: string | null
          pinned?: boolean
          rows?: Json
          sources?: Json
          sport: string
          strategy?: string | null
          thesis: string
          title: string
        }
        Update: {
          archived_at?: string | null
          candidates?: Json
          columns?: Json
          created_at?: string
          id?: string
          metrics?: Json
          model?: string | null
          pinned?: boolean
          rows?: Json
          sources?: Json
          sport?: string
          strategy?: string | null
          thesis?: string
          title?: string
        }
        Relationships: []
      }
      targets: {
        Row: {
          archived_at: string | null
          athlete_id: string | null
          created_at: string
          direction: string | null
          event_id: string | null
          game_label: string | null
          id: string
          kind: string
          market: string | null
          note: string | null
          opponent_abbr: string | null
          player_name: string | null
          sport: string
          strategy: string | null
          team_abbr: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          athlete_id?: string | null
          created_at?: string
          direction?: string | null
          event_id?: string | null
          game_label?: string | null
          id?: string
          kind: string
          market?: string | null
          note?: string | null
          opponent_abbr?: string | null
          player_name?: string | null
          sport: string
          strategy?: string | null
          team_abbr?: string | null
        }
        Update: {
          archived_at?: string | null
          athlete_id?: string | null
          created_at?: string
          direction?: string | null
          event_id?: string | null
          game_label?: string | null
          id?: string
          kind?: string
          market?: string | null
          note?: string | null
          opponent_abbr?: string | null
          player_name?: string | null
          sport?: string
          strategy?: string | null
          team_abbr?: string | null
        }
        Relationships: []
      }
      total_predictions: {
        Row: {
          created_at: string
          event_id: string
          id: string
          line: number
          model: string
          note: string | null
          pick: string
          probability: number
          sources: NonNullable<Json>
          sport: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          line: number
          model: string
          note?: string | null
          pick: string
          probability: number
          sources?: NonNullable<Json>
          sport: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          line?: number
          model?: string
          note?: string | null
          pick?: string
          probability?: number
          sources?: NonNullable<Json>
          sport?: string
        }
        Relationships: []
      }
      watchlist: {
        Row: {
          athlete_id: string
          created_at: string
          id: string
          notes: string | null
          player_name: string
          player_position: string | null
          sport: string
          team_abbr: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          id?: string
          notes?: string | null
          player_name: string
          player_position?: string | null
          sport: string
          team_abbr: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          player_name?: string
          player_position?: string | null
          sport?: string
          team_abbr?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
