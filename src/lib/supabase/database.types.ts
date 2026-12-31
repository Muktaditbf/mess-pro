export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      app_errors: {
        Row: {
          count: number;
          first_seen: string;
          last_seen: string;
          message: string;
          place: string;
        };
        ComputedFields: never;
        Insert: {
          count?: number;
          first_seen?: string;
          last_seen?: string;
          message: string;
          place: string;
        };
        Update: {
          count?: number;
          first_seen?: string;
          last_seen?: string;
          message?: string;
          place?: string;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          id: number;
          mess_id: string | null;
          new: Json | null;
          old: Json | null;
          row_id: string | null;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          mess_id?: string | null;
          new?: Json | null;
          old?: Json | null;
          row_id?: string | null;
          table_name: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          mess_id?: string | null;
          new?: Json | null;
          old?: Json | null;
          row_id?: string | null;
          table_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_log_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      bazar_duty: {
        Row: {
          date: string;
          id: string;
          member_id: string;
          mess_id: string;
        };
        ComputedFields: never;
        Insert: {
          date: string;
          id?: string;
          member_id: string;
          mess_id: string;
        };
        Update: {
          date?: string;
          id?: string;
          member_id?: string;
          mess_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bazar_duty_member_id_mess_id_fkey";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "bazar_duty_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      bazar_entries: {
        Row: {
          amount_poisha: number;
          approved_by: string | null;
          created_at: string;
          created_by: string | null;
          date: string;
          id: string;
          import_key: string | null;
          mess_id: string;
          month_id: string;
          note: string | null;
          paid_by_member_id: string | null;
          receipt_path: string | null;
          shopper_ids: string[];
          status: Database["public"]["Enums"]["entry_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_poisha: number;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          date: string;
          id?: string;
          import_key?: string | null;
          mess_id: string;
          month_id?: string;
          note?: string | null;
          paid_by_member_id?: string | null;
          receipt_path?: string | null;
          shopper_ids?: string[];
          status?: Database["public"]["Enums"]["entry_status"];
          updated_at?: string;
        };
        Update: {
          amount_poisha?: number;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          date?: string;
          id?: string;
          import_key?: string | null;
          mess_id?: string;
          month_id?: string;
          note?: string | null;
          paid_by_member_id?: string | null;
          receipt_path?: string | null;
          shopper_ids?: string[];
          status?: Database["public"]["Enums"]["entry_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bazar_entries_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bazar_entries_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bazar_entries_month_id_mess_id_fkey";
            columns: ["month_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "months";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "bazar_entries_paid_by_member_id_mess_id_fkey";
            columns: ["paid_by_member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
        ];
      };
      bill_categories: {
        Row: {
          id: string;
          key: string | null;
          mess_id: string;
          name: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          key?: string | null;
          mess_id: string;
          name?: string | null;
        };
        Update: {
          id?: string;
          key?: string | null;
          mess_id?: string;
          name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "bill_categories_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      bill_payments: {
        Row: {
          amount_poisha: number;
          bill_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          import_key: string | null;
          member_id: string;
          mess_id: string;
          month_id: string;
          paid_on: string;
          status: Database["public"]["Enums"]["entry_status"];
        };
        ComputedFields: never;
        Insert: {
          amount_poisha: number;
          bill_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          import_key?: string | null;
          member_id: string;
          mess_id: string;
          month_id: string;
          paid_on?: string;
          status?: Database["public"]["Enums"]["entry_status"];
        };
        Update: {
          amount_poisha?: number;
          bill_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          import_key?: string | null;
          member_id?: string;
          mess_id?: string;
          month_id?: string;
          paid_on?: string;
          status?: Database["public"]["Enums"]["entry_status"];
        };
        Relationships: [
          {
            foreignKeyName: "bill_payments_bill_id_fkey";
            columns: ["bill_id"];
            isOneToOne: false;
            referencedRelation: "bills";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bill_payments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bill_payments_member_id_mess_id_fkey";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "bill_payments_month_id_mess_id_fkey";
            columns: ["month_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "months";
            referencedColumns: ["id", "mess_id"];
          },
        ];
      };
      bill_shares: {
        Row: {
          amount_poisha: number;
          bill_id: string;
          member_id: string;
          mess_id: string;
          month_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_poisha: number;
          bill_id: string;
          member_id: string;
          mess_id: string;
          month_id: string;
        };
        Update: {
          amount_poisha?: number;
          bill_id?: string;
          member_id?: string;
          mess_id?: string;
          month_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bill_shares_bill_id_fkey";
            columns: ["bill_id"];
            isOneToOne: false;
            referencedRelation: "bills";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bill_shares_member_id_mess_id_fkey";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "bill_shares_month_id_mess_id_fkey";
            columns: ["month_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "months";
            referencedColumns: ["id", "mess_id"];
          },
        ];
      };
      bills: {
        Row: {
          amount_poisha: number;
          category_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          import_key: string | null;
          mess_id: string;
          month_id: string;
          note: string | null;
          paid_by_member_id: string | null;
          recurring: boolean;
          split: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_poisha: number;
          category_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          import_key?: string | null;
          mess_id: string;
          month_id: string;
          note?: string | null;
          paid_by_member_id?: string | null;
          recurring?: boolean;
          split?: string;
          updated_at?: string;
        };
        Update: {
          amount_poisha?: number;
          category_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          import_key?: string | null;
          mess_id?: string;
          month_id?: string;
          note?: string | null;
          paid_by_member_id?: string | null;
          recurring?: boolean;
          split?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bills_category_id_mess_id_fkey";
            columns: ["category_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "bill_categories";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "bills_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bills_month_id_mess_id_fkey";
            columns: ["month_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "months";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "bills_paid_by_member_id_mess_id_fkey";
            columns: ["paid_by_member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
        ];
      };
      deposits: {
        Row: {
          amount_poisha: number;
          approved_by: string | null;
          bazar_entry_id: string | null;
          created_at: string;
          created_by: string | null;
          date: string;
          id: string;
          import_key: string | null;
          member_id: string;
          mess_id: string;
          method: Database["public"]["Enums"]["payment_method"];
          month_id: string;
          note: string | null;
          status: Database["public"]["Enums"]["entry_status"];
          trx_id: string | null;
          type: Database["public"]["Enums"]["deposit_type"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_poisha: number;
          approved_by?: string | null;
          bazar_entry_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          date: string;
          id?: string;
          import_key?: string | null;
          member_id: string;
          mess_id: string;
          method?: Database["public"]["Enums"]["payment_method"];
          month_id?: string;
          note?: string | null;
          status?: Database["public"]["Enums"]["entry_status"];
          trx_id?: string | null;
          type?: Database["public"]["Enums"]["deposit_type"];
          updated_at?: string;
        };
        Update: {
          amount_poisha?: number;
          approved_by?: string | null;
          bazar_entry_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          date?: string;
          id?: string;
          import_key?: string | null;
          member_id?: string;
          mess_id?: string;
          method?: Database["public"]["Enums"]["payment_method"];
          month_id?: string;
          note?: string | null;
          status?: Database["public"]["Enums"]["entry_status"];
          trx_id?: string | null;
          type?: Database["public"]["Enums"]["deposit_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deposits_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deposits_bazar_entry_id_fkey";
            columns: ["bazar_entry_id"];
            isOneToOne: true;
            referencedRelation: "bazar_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deposits_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deposits_member_id_mess_id_fkey";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "deposits_month_id_mess_id_fkey";
            columns: ["month_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "months";
            referencedColumns: ["id", "mess_id"];
          },
        ];
      };
      import_drafts: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          mess_id: string;
          plan: NonNullable<Json>;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          mess_id: string;
          plan: NonNullable<Json>;
          source: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          mess_id?: string;
          plan?: NonNullable<Json>;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_drafts_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_drafts_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      join_requests: {
        Row: {
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          display_name: string;
          id: string;
          mess_id: string;
          status: Database["public"]["Enums"]["request_status"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          display_name: string;
          id?: string;
          mess_id: string;
          status?: Database["public"]["Enums"]["request_status"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          display_name?: string;
          id?: string;
          mess_id?: string;
          status?: Database["public"]["Enums"]["request_status"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "join_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "join_requests_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "join_requests_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      meal_requests: {
        Row: {
          change: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          date: string | null;
          decided_at: string | null;
          decided_by: string | null;
          id: string;
          kind: string;
          member_id: string;
          mess_id: string;
          status: Database["public"]["Enums"]["entry_status"];
        };
        ComputedFields: never;
        Insert: {
          change: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          date?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          kind: string;
          member_id: string;
          mess_id: string;
          status?: Database["public"]["Enums"]["entry_status"];
        };
        Update: {
          change?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          date?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          kind?: string;
          member_id?: string;
          mess_id?: string;
          status?: Database["public"]["Enums"]["entry_status"];
        };
        Relationships: [
          {
            foreignKeyName: "meal_requests_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meal_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meal_requests_member_id_mess_id_fkey";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "meal_requests_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      meals: {
        Row: {
          breakfast: number;
          breakfast_set: boolean;
          date: string;
          dinner: number;
          dinner_set: boolean;
          guest_breakfast: number;
          guest_dinner: number;
          id: string;
          member_id: string;
          mess_id: string;
          month_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          breakfast?: number;
          breakfast_set?: boolean;
          date: string;
          dinner?: number;
          dinner_set?: boolean;
          guest_breakfast?: number;
          guest_dinner?: number;
          id?: string;
          member_id: string;
          mess_id: string;
          month_id: string;
          updated_at?: string;
        };
        Update: {
          breakfast?: number;
          breakfast_set?: boolean;
          date?: string;
          dinner?: number;
          dinner_set?: boolean;
          guest_breakfast?: number;
          guest_dinner?: number;
          id?: string;
          member_id?: string;
          mess_id?: string;
          month_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "meals_member_id_mess_id_fkey";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "meals_month_id_mess_id_fkey";
            columns: ["month_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "months";
            referencedColumns: ["id", "mess_id"];
          },
        ];
      };
      member_aliases: {
        Row: {
          alias: string;
          member_id: string;
          mess_id: string;
        };
        ComputedFields: never;
        Insert: {
          alias: string;
          member_id: string;
          mess_id: string;
        };
        Update: {
          alias?: string;
          member_id?: string;
          mess_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_aliases_member_id_mess_id_fkey";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "member_aliases_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      mess_contacts: {
        Row: {
          created_at: string;
          id: string;
          is_cook: boolean;
          mess_id: string;
          name: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_cook?: boolean;
          mess_id: string;
          name: string;
          phone: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_cook?: boolean;
          mess_id?: string;
          name?: string;
          phone?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mess_contacts_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      mess_invites: {
        Row: {
          created_at: string;
          created_by: string | null;
          display_name: string;
          email: string;
          id: string;
          member_id: string | null;
          mess_id: string;
          role: Database["public"]["Enums"]["mess_role"];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          display_name: string;
          email: string;
          id?: string;
          member_id?: string | null;
          mess_id: string;
          role?: Database["public"]["Enums"]["mess_role"];
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          display_name?: string;
          email?: string;
          id?: string;
          member_id?: string | null;
          mess_id?: string;
          role?: Database["public"]["Enums"]["mess_role"];
        };
        Relationships: [
          {
            foreignKeyName: "mess_invites_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mess_invites_member_fk";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "mess_invites_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      mess_members: {
        Row: {
          created_at: string;
          default_breakfast: boolean;
          default_dinner: boolean;
          display_name: string;
          id: string;
          joined_on: string;
          left_on: string | null;
          mess_id: string;
          role: Database["public"]["Enums"]["mess_role"];
          sort_order: number;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          default_breakfast?: boolean;
          default_dinner?: boolean;
          display_name: string;
          id?: string;
          joined_on: string;
          left_on?: string | null;
          mess_id: string;
          role?: Database["public"]["Enums"]["mess_role"];
          sort_order?: number;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          default_breakfast?: boolean;
          default_dinner?: boolean;
          display_name?: string;
          id?: string;
          joined_on?: string;
          left_on?: string | null;
          mess_id?: string;
          role?: Database["public"]["Enums"]["mess_role"];
          sort_order?: number;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mess_members_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mess_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      messes: {
        Row: {
          address: string | null;
          bills_mode: string;
          breakfast_cutoff: string;
          created_at: string;
          created_by: string | null;
          dinner_cutoff: string;
          disabled: boolean;
          id: string;
          invite_code: string;
          name: string;
          sheet_error: string | null;
          sheet_id: string | null;
          sheet_status: string;
          sheet_synced_at: string | null;
          view_code: string | null;
          whatsapp_link: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          bills_mode?: string;
          breakfast_cutoff?: string;
          created_at?: string;
          created_by?: string | null;
          dinner_cutoff?: string;
          disabled?: boolean;
          id?: string;
          invite_code: string;
          name: string;
          sheet_error?: string | null;
          sheet_id?: string | null;
          sheet_status?: string;
          sheet_synced_at?: string | null;
          view_code?: string | null;
          whatsapp_link?: string | null;
        };
        Update: {
          address?: string | null;
          bills_mode?: string;
          breakfast_cutoff?: string;
          created_at?: string;
          created_by?: string | null;
          dinner_cutoff?: string;
          disabled?: boolean;
          id?: string;
          invite_code?: string;
          name?: string;
          sheet_error?: string | null;
          sheet_id?: string | null;
          sheet_status?: string;
          sheet_synced_at?: string | null;
          view_code?: string | null;
          whatsapp_link?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "messes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      months: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          created_at: string;
          id: string;
          mess_id: string;
          month: number;
          recurring_copied: boolean;
          reopen_reason: string | null;
          status: Database["public"]["Enums"]["month_status"];
          year: number;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          id?: string;
          mess_id: string;
          month: number;
          recurring_copied?: boolean;
          reopen_reason?: string | null;
          status?: Database["public"]["Enums"]["month_status"];
          year: number;
        };
        Update: {
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          id?: string;
          mess_id?: string;
          month?: number;
          recurring_copied?: boolean;
          reopen_reason?: string | null;
          status?: Database["public"]["Enums"]["month_status"];
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: "months_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "months_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
        ];
      };
      opening_balances: {
        Row: {
          amount_poisha: number;
          by_hand_poisha: number;
          member_id: string;
          mess_id: string;
          month_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_poisha: number;
          by_hand_poisha?: number;
          member_id: string;
          mess_id: string;
          month_id: string;
        };
        Update: {
          amount_poisha?: number;
          by_hand_poisha?: number;
          member_id?: string;
          mess_id?: string;
          month_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "opening_balances_member_id_mess_id_fkey";
            columns: ["member_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "mess_members";
            referencedColumns: ["id", "mess_id"];
          },
          {
            foreignKeyName: "opening_balances_month_id_mess_id_fkey";
            columns: ["month_id", "mess_id"];
            isOneToOne: false;
            referencedRelation: "months";
            referencedColumns: ["id", "mess_id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          id: string;
          locale: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
          locale?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          locale?: string;
          name?: string;
        };
        Relationships: [];
      };
      sheet_sync_state: {
        Row: {
          attempts: number;
          dirty_since: string | null;
          edits_draft_id: string | null;
          last_error: string | null;
          last_hash: string | null;
          last_refs: Json | null;
          last_rows: Json | null;
          last_synced_at: string | null;
          mess_id: string;
          month_id: string;
          next_try_at: string | null;
          sync_lock_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          dirty_since?: string | null;
          edits_draft_id?: string | null;
          last_error?: string | null;
          last_hash?: string | null;
          last_refs?: Json | null;
          last_rows?: Json | null;
          last_synced_at?: string | null;
          mess_id: string;
          month_id: string;
          next_try_at?: string | null;
          sync_lock_until?: string | null;
        };
        Update: {
          attempts?: number;
          dirty_since?: string | null;
          edits_draft_id?: string | null;
          last_error?: string | null;
          last_hash?: string | null;
          last_refs?: Json | null;
          last_rows?: Json | null;
          last_synced_at?: string | null;
          mess_id?: string;
          month_id?: string;
          next_try_at?: string | null;
          sync_lock_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sheet_sync_state_edits_draft_id_fkey";
            columns: ["edits_draft_id"];
            isOneToOne: false;
            referencedRelation: "import_drafts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sheet_sync_state_mess_id_fkey";
            columns: ["mess_id"];
            isOneToOne: false;
            referencedRelation: "messes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sheet_sync_state_month_id_fkey";
            columns: ["month_id"];
            isOneToOne: true;
            referencedRelation: "months";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_email_invite: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      anonymize_user: { Args: { p_user_id: string }; Returns: undefined };
      apply_import: {
        Args: {
          p_actor: string;
          p_mess_id: string;
          p_month_id: string;
          p_plan: Json;
        };
        Returns: undefined;
      };
      apply_sheet_money_edits: {
        Args: { p_edits: Json; p_mess_id: string; p_month_id: string };
        Returns: number;
      };
      apply_sheet_sync: {
        Args: { p_changes: Json; p_mess_id: string; p_month_id: string };
        Returns: Json;
      };
      cancel_meal_request: { Args: { p_id: string }; Returns: undefined };
      claim_sheet_sync: { Args: { p_month_id: string }; Returns: boolean };
      close_month: {
        Args: { p_actor: string; p_balances: Json; p_month_id: string };
        Returns: undefined;
      };
      create_mess: {
        Args: { p_address?: string; p_display_name: string; p_name: string };
        Returns: string;
      };
      decide_bill_payment: {
        Args: { p_approve: boolean; p_id: string };
        Returns: undefined;
      };
      decide_join: {
        Args: {
          p_approve: boolean;
          p_member_id?: string;
          p_request_id: string;
        };
        Returns: undefined;
      };
      decide_meal_request: {
        Args: { p_approve: boolean; p_id: string };
        Returns: undefined;
      };
      delete_bill_payment: { Args: { p_id: string }; Returns: undefined };
      dhaka_today: { Args: Record<PropertyKey, never>; Returns: string };
      ensure_months: { Args: { p_mess_id: string }; Returns: undefined };
      get_month: { Args: { p_month_id: string }; Returns: Json };
      get_month_data: {
        Args: { p_mess_id: string; p_month: string };
        Returns: Json;
      };
      leave_mess: {
        Args: { p_actor: string; p_member_id: string };
        Returns: undefined;
      };
      log_app_error: {
        Args: { p_message: string; p_place: string };
        Returns: undefined;
      };
      log_sign_in: { Args: Record<PropertyKey, never>; Returns: undefined };
      my_join_request: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          id: string;
          mess_name: string;
        }[];
      };
      record_bill_payment: {
        Args: {
          p_amount: number;
          p_bill_id: string;
          p_member_id: string;
          p_paid_on: string;
        };
        Returns: string;
      };
      regenerate_invite_code: { Args: { p_mess_id: string }; Returns: string };
      remove_member: { Args: { p_member_id: string }; Returns: string };
      reopen_month: {
        Args: { p_month_id: string; p_reason: string };
        Returns: undefined;
      };
      request_default_change: {
        Args: { p_breakfast: boolean; p_dinner: boolean };
        Returns: string;
      };
      request_join: {
        Args: { p_code: string; p_display_name: string };
        Returns: string;
      };
      request_meal_change: {
        Args: { p_change: Json; p_date: string };
        Returns: string;
      };
      save_bill: {
        Args: {
          p_amount: number;
          p_category_id: string;
          p_id: string;
          p_month_id: string;
          p_note: string;
          p_paid_by: string;
          p_recurring: boolean;
          p_shares: Json;
        };
        Returns: string;
      };
      set_mess_sheet: {
        Args: { p_actor: string; p_mess_id: string; p_sheet_id?: string };
        Returns: undefined;
      };
      set_previous_balance: {
        Args: { p_amount: number; p_member_id: string; p_month_id: string };
        Returns: undefined;
      };
      start_new_months: { Args: Record<PropertyKey, never>; Returns: number };
      undo_delete: {
        Args: { p_id: string; p_table: string };
        Returns: undefined;
      };
    };
    Enums: {
      deposit_type: "deposit" | "refund";
      entry_status: "pending" | "approved" | "rejected";
      mess_role: "manager" | "member";
      month_status: "open" | "closed";
      payment_method: "cash" | "bkash" | "nagad" | "other";
      request_status: "pending" | "approved" | "rejected";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      deposit_type: ["deposit", "refund"],
      entry_status: ["pending", "approved", "rejected"],
      mess_role: ["manager", "member"],
      month_status: ["open", "closed"],
      payment_method: ["cash", "bkash", "nagad", "other"],
      request_status: ["pending", "approved", "rejected"],
    },
  },
} as const;
