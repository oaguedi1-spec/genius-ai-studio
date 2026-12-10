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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      avatar_assets: {
        Row: {
          active: boolean
          asset_key: string
          consent_confirmed: boolean
          created_at: string
          id: string
          is_authorized: boolean
          label: string
          source_type: string
          user_id: string | null
        }
        Insert: {
          active?: boolean
          asset_key: string
          consent_confirmed?: boolean
          created_at?: string
          id?: string
          is_authorized?: boolean
          label: string
          source_type: string
          user_id?: string | null
        }
        Update: {
          active?: boolean
          asset_key?: string
          consent_confirmed?: boolean
          created_at?: string
          id?: string
          is_authorized?: boolean
          label?: string
          source_type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      avatar_jobs: {
        Row: {
          approval_notes: string | null
          approved_at: string | null
          approved_by: string | null
          aspect_ratio: string
          asset_id: string
          backdrop_key: string | null
          created_at: string
          credit_unit: string
          duration_seconds: number
          estimated_credits: number
          estimated_provider_cost_usd: number
          failure_reason: string | null
          id: string
          idempotency_key: string
          output_url: string | null
          presenter_key: string | null
          product_photo_ids: string[]
          prompt: string
          provider: string
          provider_job_id: string | null
          refunded_at: string | null
          rejected_at: string | null
          rejected_by: string | null
          script_text: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          aspect_ratio: string
          asset_id: string
          backdrop_key?: string | null
          created_at?: string
          credit_unit?: string
          duration_seconds: number
          estimated_credits: number
          estimated_provider_cost_usd?: number
          failure_reason?: string | null
          id?: string
          idempotency_key: string
          output_url?: string | null
          presenter_key?: string | null
          product_photo_ids?: string[]
          prompt: string
          provider?: string
          provider_job_id?: string | null
          refunded_at?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          script_text: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          aspect_ratio?: string
          asset_id?: string
          backdrop_key?: string | null
          created_at?: string
          credit_unit?: string
          duration_seconds?: number
          estimated_credits?: number
          estimated_provider_cost_usd?: number
          failure_reason?: string | null
          id?: string
          idempotency_key?: string
          output_url?: string | null
          presenter_key?: string | null
          product_photo_ids?: string[]
          prompt?: string
          provider?: string
          provider_job_id?: string | null
          refunded_at?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          script_text?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avatar_jobs_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "avatar_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_accounts: {
        Row: {
          billing_block_reason: string | null
          billing_blocked: boolean
          purchased_credits: number
          reserved_credits: number
          reserved_video_credits: number
          trial_credits: number
          updated_at: string
          user_id: string
          video_credits: number
        }
        Insert: {
          billing_block_reason?: string | null
          billing_blocked?: boolean
          purchased_credits?: number
          reserved_credits?: number
          reserved_video_credits?: number
          trial_credits?: number
          updated_at?: string
          user_id: string
          video_credits?: number
        }
        Update: {
          billing_block_reason?: string | null
          billing_blocked?: boolean
          purchased_credits?: number
          reserved_credits?: number
          reserved_video_credits?: number
          trial_credits?: number
          updated_at?: string
          user_id?: string
          video_credits?: number
        }
        Relationships: []
      }
      credit_ledger: {
        Row: {
          bucket: string
          created_at: string
          delta: number
          id: string
          idempotency_key: string
          kind: string
          metadata: Json
          reference_id: string
          reference_type: string
          unit: string
          user_id: string
        }
        Insert: {
          bucket: string
          created_at?: string
          delta: number
          id?: string
          idempotency_key: string
          kind: string
          metadata?: Json
          reference_id: string
          reference_type: string
          unit?: string
          user_id: string
        }
        Update: {
          bucket?: string
          created_at?: string
          delta?: number
          id?: string
          idempotency_key?: string
          kind?: string
          metadata?: Json
          reference_id?: string
          reference_type?: string
          unit?: string
          user_id?: string
        }
        Relationships: []
      }
      paddle_orders: {
        Row: {
          amount_cents: number
          blocked_at: string | null
          created_at: string
          credit_unit: string
          credited_at: string | null
          credits_to_grant: number
          currency: string
          id: string
          paddle_customer_id: string | null
          paddle_price_id: string
          paddle_transaction_id: string | null
          quantity: number
          sku: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_cents: number
          blocked_at?: string | null
          created_at?: string
          credit_unit?: string
          credited_at?: string | null
          credits_to_grant: number
          currency: string
          id?: string
          paddle_customer_id?: string | null
          paddle_price_id: string
          paddle_transaction_id?: string | null
          quantity?: number
          sku?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          blocked_at?: string | null
          created_at?: string
          credit_unit?: string
          credited_at?: string | null
          credits_to_grant?: number
          currency?: string
          id?: string
          paddle_customer_id?: string | null
          paddle_price_id?: string
          paddle_transaction_id?: string | null
          quantity?: number
          sku?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      paddle_webhook_events: {
        Row: {
          event_id: string
          event_type: string
          id: string
          order_id: string | null
          paddle_transaction_id: string | null
          payload: Json
          processing_status: string
          received_at: string
        }
        Insert: {
          event_id: string
          event_type: string
          id?: string
          order_id?: string | null
          paddle_transaction_id?: string | null
          payload: Json
          processing_status?: string
          received_at?: string
        }
        Update: {
          event_id?: string
          event_type?: string
          id?: string
          order_id?: string | null
          paddle_transaction_id?: string | null
          payload?: Json
          processing_status?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "paddle_webhook_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "paddle_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      product_photo_uploads: {
        Row: {
          created_at: string
          id: string
          mime_type: string
          original_filename: string
          size_bytes: number
          storage_bucket: string
          storage_path: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          mime_type: string
          original_filename: string
          size_bytes: number
          storage_bucket?: string
          storage_path: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          mime_type?: string
          original_filename?: string
          size_bytes?: number
          storage_bucket?: string
          storage_path?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      block_paddle_order_dispute: {
        Args: {
          _action: string
          _event_id: string
          _event_type: string
          _paddle_transaction_id: string
          _payload: Json
          _reason: string
        }
        Returns: Json
      }
      claim_avatar_dispatch: {
        Args: { _admin_id: string; _job_id: string }
        Returns: Json
      }
      credit_paddle_order: {
        Args: {
          _amount_cents: number
          _currency: string
          _event_id: string
          _event_type: string
          _order_id: string
          _paddle_customer_id: string
          _paddle_transaction_id: string
          _payload: Json
          _price_id: string
          _quantity: number
        }
        Returns: Json
      }
      decide_avatar_job: {
        Args: {
          _admin_id: string
          _decision: string
          _job_id: string
          _notes?: string
        }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      reserve_avatar_job: {
        Args: {
          _aspect_ratio: string
          _asset_id: string
          _duration_seconds: number
          _estimated_credits: number
          _idempotency_key: string
          _prompt: string
          _script_text: string
          _user_id: string
        }
        Returns: Json
      }
      reserve_studio_avatar_job: {
        Args: {
          _aspect_ratio: string
          _asset_id: string
          _backdrop_key: string
          _duration_seconds: number
          _idempotency_key: string
          _presenter_key: string
          _product_photo_ids: string[]
          _prompt: string
          _script_text: string
          _user_id: string
        }
        Returns: Json
      }
      settle_avatar_job: {
        Args: {
          _failure_reason?: string
          _job_id: string
          _outcome: string
          _output_url?: string
          _provider_job_id?: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
