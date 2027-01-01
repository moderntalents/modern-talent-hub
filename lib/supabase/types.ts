// Hand-written to match supabase/migrations/0001_init.sql.
// If you evolve the schema, regenerate with the Supabase CLI instead:
//   npx supabase gen types typescript --project-id <ref> > lib/supabase/types.ts
//
// `Relationships` mirrors the real foreign keys declared in the migration
// (Postgres's default `<table>_<column>_fkey` naming) so that embedded/joined
// selects like `.select("*, subjects(name)")` type-check the embedded shape.

export type UserRole = "student" | "teacher" | "admin";
export type ActivityCategory = "sports" | "martial" | "performing" | "creative";
export type BillingCycle = "month" | "term" | "week" | "lesson" | "day" | "one-time" | "free";
export type LessonStatus = "draft" | "published";
export type SubscriptionStatus = "pending_payment" | "active" | "cancelled" | "expired";
export type TransactionStatus = "pending" | "completed" | "failed" | "cancelled" | "expired" | "review";
export type ConfirmedVia = "callback" | "query" | "admin";
export type PaymentReviewReason =
  | "amount_mismatch"
  | "phone_mismatch"
  | "paid_after_failure"
  | "double_payment"
  | "no_result"
  | "prompt_unconfirmed"
  | "unmatched_callback"
  | "other";
export type PaymentDecision = "approved" | "not_paid" | "refunded" | "dismissed";
export type MpesaCallbackOutcome =
  | "received"
  | "credited"
  | "duplicate"
  | "failed_recorded"
  | "amount_mismatch"
  | "merchant_mismatch"
  | "unmatched"
  | "query_unavailable"
  | "rejected";
export type WithdrawalStatus = "pending" | "processing" | "review" | "successful" | "failed" | "reversed";
export type B2CAttemptStatus = "requested" | "accepted" | "succeeded" | "failed" | "ambiguous" | "superseded";
export type ReconciliationEventType =
  | "attempt_created"
  | "attempt_resolved"
  | "attempt_superseded_late_result"
  | "swept_to_review"
  | "retry_authorized"
  | "admin_resolved"
  | "urgent_review_flagged";

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: UserRole;
          full_name: string;
          phone: string | null;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["profiles"]["Row"]> & { id: string };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Row"]>;
        Relationships: [];
      };
      student_profiles: {
        Row: {
          profile_id: string;
          grade: string | null;
          school_name: string | null;
          parent_phone: string | null;
          /** PP1, PP2, G1 … G12 — set by the database from `grade` (migration 0024); never written directly. */
          grade_code: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["student_profiles"]["Row"]> & {
          profile_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["student_profiles"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "student_profiles_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      teacher_profiles: {
        Row: {
          profile_id: string;
          bio: string | null;
          specialty: string | null;
          approved: boolean;
          approval_source?: "person" | "automatic" | null;
          payout_method: "mpesa" | "bank";
          mpesa_number: string | null;
          bank_name: string | null;
          bank_account: string | null;
          wallet_balance: number;
        };
        Insert: Partial<Database["public"]["Tables"]["teacher_profiles"]["Row"]> & {
          profile_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["teacher_profiles"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "teacher_profiles_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      education_levels: {
        Row: {
          code: string;
          name: string;
          grades: string;
          order_index: number;
        };
        Insert: Database["public"]["Tables"]["education_levels"]["Row"];
        Update: Partial<Database["public"]["Tables"]["education_levels"]["Row"]>;
        Relationships: [];
      };
      subjects: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          color: string;
          order_index: number;
          /** education_levels.code (migration 0024). */
          level: string;
          /** Senior School only: core | stem | social_sciences | arts_sports. */
          pathway: string | null;
          active: boolean;
        };
        Insert: Partial<Database["public"]["Tables"]["subjects"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["subjects"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "subjects_level_fkey";
            columns: ["level"];
            isOneToOne: false;
            referencedRelation: "education_levels";
            referencedColumns: ["code"];
          },
        ];
      };
      lessons: {
        Row: {
          id: string;
          subject_id: string;
          teacher_id: string | null;
          title: string;
          description: string | null;
          video_url: string | null;
          price: number;
          billing: BillingCycle;
          status: LessonStatus;
          order_index: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["lessons"]["Row"]> & {
          subject_id: string;
          title: string;
        };
        Update: Partial<Database["public"]["Tables"]["lessons"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "lessons_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lessons_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      lesson_materials: {
        Row: {
          id: string;
          lesson_id: string;
          file_name: string;
          storage_path: string;
          file_type: string | null;
          file_size: number | null;
          uploaded_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["lesson_materials"]["Row"]> & {
          lesson_id: string;
          file_name: string;
          storage_path: string;
        };
        Update: Partial<Database["public"]["Tables"]["lesson_materials"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "lesson_materials_lesson_id_fkey";
            columns: ["lesson_id"];
            isOneToOne: false;
            referencedRelation: "lessons";
            referencedColumns: ["id"];
          },
        ];
      };
      assignments: {
        Row: {
          id: string;
          lesson_id: string;
          title: string;
          instructions: string | null;
          due_date: string | null;
          max_score: number;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["assignments"]["Row"]> & {
          lesson_id: string;
          title: string;
        };
        Update: Partial<Database["public"]["Tables"]["assignments"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "assignments_lesson_id_fkey";
            columns: ["lesson_id"];
            isOneToOne: false;
            referencedRelation: "lessons";
            referencedColumns: ["id"];
          },
        ];
      };
      assignment_submissions: {
        Row: {
          id: string;
          assignment_id: string;
          student_id: string;
          storage_path: string;
          file_name: string;
          submitted_at: string;
          grade: number | null;
          feedback: string | null;
          graded_at: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["assignment_submissions"]["Row"]> & {
          assignment_id: string;
          student_id: string;
          storage_path: string;
          file_name: string;
        };
        Update: Partial<Database["public"]["Tables"]["assignment_submissions"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "assignment_submissions_assignment_id_fkey";
            columns: ["assignment_id"];
            isOneToOne: false;
            referencedRelation: "assignments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assignment_submissions_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      activities: {
        Row: {
          id: string;
          teacher_id: string;
          category: ActivityCategory;
          activity_type: string;
          sub_type: string | null;
          title: string;
          description: string | null;
          level: string | null;
          age_range: string | null;
          location: string | null;
          price: number;
          billing: BillingCycle;
          status: LessonStatus;
          /** Set while a draft is archived (0043_archive_activities.sql); absent on a database without it. */
          archived_at?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["activities"]["Row"]> & {
          teacher_id: string;
          category: ActivityCategory;
          activity_type: string;
          title: string;
        };
        Update: Partial<Database["public"]["Tables"]["activities"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "activities_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_materials: {
        Row: {
          id: string;
          activity_id: string;
          file_name: string;
          storage_path: string;
          file_type: string | null;
          file_size: number | null;
          uploaded_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["activity_materials"]["Row"]> & {
          activity_id: string;
          file_name: string;
          storage_path: string;
        };
        Update: Partial<Database["public"]["Tables"]["activity_materials"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "activity_materials_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: false;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
        ];
      };
      // Server only (0037_video_streams.sql).
      video_streams: {
        Row: {
          id: string;
          bucket: string;
          storage_path: string;
          provider_video_id: string | null;
          status: "sending" | "processing" | "ready" | "failed" | "deleting";
          attempts: number;
          width: number | null;
          height: number | null;
          duration_seconds: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["video_streams"]["Row"]> & {
          bucket: string;
          storage_path: string;
        };
        Update: Partial<Database["public"]["Tables"]["video_streams"]["Row"]>;
        Relationships: [];
      };
      subscriptions: {
        Row: {
          id: string;
          student_id: string;
          // Exactly one of the three (0036_lesson_pricing.sql, 0042_hubs_and_communities.sql).
          activity_id: string | null;
          lesson_id: string | null;
          hub_id?: string | null; // 0042_hubs_and_communities.sql
          teacher_id: string;
          status: SubscriptionStatus;
          current_period_end: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["subscriptions"]["Row"]> & {
          student_id: string;
          teacher_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["subscriptions"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "subscriptions_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: false;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_lesson_id_fkey";
            columns: ["lesson_id"];
            isOneToOne: false;
            referencedRelation: "lessons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      // Server only, like every hub table: the rest are reached through functions (lib/hubs/service.ts).
      hubs: {
        Row: { id: string; organiser_id: string; kind: "hub" | "community"; title: string; status: string; cover_path: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      hub_materials: {
        Row: { id: string; hub_id: string; storage_path: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      payment_transactions: {
        Row: {
          id: string;
          subscription_id: string;
          student_id: string;
          teacher_id: string;
          amount: number;
          currency: string;
          provider: string;
          provider_reference: string | null;
          checkout_request_id: string | null;
          status: TransactionStatus;
          teacher_share: number;
          platform_share: number;
          created_at: string;
          completed_at: string | null;
          // Added by 0013_payment_state_machine_and_ledger.sql (Phase 1: database only; Phase 2 is the first app code to use these).
          expected_amount: number;
          merchant_request_id: string | null;
          phone: string | null;
          result_code: number | null;
          result_desc: string | null;
          callback_amount: number | null;
          callback_phone: string | null;
          paid_at: string | null;
          confirmed_via: ConfirmedVia | null;
          callback_received_at: string | null;
          last_queried_at: string | null;
          query_attempts: number;
          teacher_pct: number | null;
          platform_pct: number | null;
          credited_at: string | null;
          needs_review: boolean;
          phone_mismatch: boolean;
          // Added by 0027_stk_reconciliation_sweep.sql.
          reconciliation_claimed_at: string | null;
          reconciliation_claim_token: string | null;
          // Added by 0032_payment_review_and_recovery.sql.
          prompt_requested_at: string | null;
          review_reason: PaymentReviewReason | null;
          review_opened_at: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["payment_transactions"]["Row"]> & {
          subscription_id: string;
          student_id: string;
          teacher_id: string;
          amount: number;
        };
        Update: Partial<Database["public"]["Tables"]["payment_transactions"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "payment_transactions_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "subscriptions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_transactions_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_transactions_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      withdrawal_requests: {
        Row: {
          id: string;
          teacher_id: string;
          amount: number;
          method: "mpesa" | "bank";
          destination: string;
          status: WithdrawalStatus;
          requested_at: string;
          processed_at: string | null;
          provider_reference: string | null;
          notes: string | null;
          // Added by 0016_coach_b2c_withdrawal.sql
          conversation_id: string | null;
          originator_conversation_id: string | null;
          result_code: number | null;
          result_desc: string | null;
          reserved_at: string | null;
          // Added by 0017_b2c_reconciliation.sql
          needs_urgent_review: boolean;
          reconciliation_claimed_at: string | null;
          reconciliation_claimed_by: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["withdrawal_requests"]["Row"]> & {
          teacher_id: string;
          amount: number;
          destination: string;
        };
        Update: Partial<Database["public"]["Tables"]["withdrawal_requests"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "withdrawal_requests_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      // Added by 0017_b2c_reconciliation.sql
      withdrawal_b2c_attempts: {
        Row: {
          id: string;
          withdrawal_request_id: string;
          attempt_number: number;
          status: B2CAttemptStatus;
          conversation_id: string | null;
          originator_conversation_id: string | null;
          requested_at: string;
          accepted_at: string | null;
          resolved_at: string | null;
          provider_reference: string | null;
          transaction_id: string | null;
          result_code: number | null;
          result_desc: string | null;
          raw_response: Json | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["withdrawal_b2c_attempts"]["Row"]> & {
          withdrawal_request_id: string;
          attempt_number: number;
        };
        Update: Partial<Database["public"]["Tables"]["withdrawal_b2c_attempts"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "withdrawal_b2c_attempts_withdrawal_request_id_fkey";
            columns: ["withdrawal_request_id"];
            isOneToOne: false;
            referencedRelation: "withdrawal_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      withdrawal_reconciliation_log: {
        Row: {
          id: number;
          created_at: string;
          withdrawal_request_id: string;
          attempt_id: string | null;
          event_type: ReconciliationEventType;
          actor: string | null;
          reason: string | null;
          detail: Json | null;
        };
        Insert: Partial<Database["public"]["Tables"]["withdrawal_reconciliation_log"]["Row"]> & {
          withdrawal_request_id: string;
          event_type: ReconciliationEventType;
        };
        Update: Partial<Database["public"]["Tables"]["withdrawal_reconciliation_log"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "withdrawal_reconciliation_log_withdrawal_request_id_fkey";
            columns: ["withdrawal_request_id"];
            isOneToOne: false;
            referencedRelation: "withdrawal_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_settings: {
        Row: {
          key: string;
          value: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["platform_settings"]["Row"]> & {
          key: string;
          value: Json;
        };
        Update: Partial<Database["public"]["Tables"]["platform_settings"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "platform_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_settings_history: {
        Row: {
          id: number;
          key: string;
          old_value: Json | null;
          new_value: Json;
          changed_by: string | null;
          changed_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["platform_settings_history"]["Row"]> & {
          key: string;
          new_value: Json;
        };
        Update: Partial<Database["public"]["Tables"]["platform_settings_history"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "platform_settings_history_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      // Added by 0013_payment_state_machine_and_ledger.sql (Phase 1: database only; Phase 2 is the first app code to use this).
      mpesa_callbacks: {
        Row: {
          id: number;
          received_at: string;
          parent_id: number | null;
          outcome: MpesaCallbackOutcome;
          outcome_detail: string | null;
          checkout_request_id: string | null;
          merchant_request_id: string | null;
          result_code: number | null;
          payload: Json;
          payment_transaction_id: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["mpesa_callbacks"]["Row"]> & {
          outcome: MpesaCallbackOutcome;
          payload: Json;
        };
        Update: Partial<Database["public"]["Tables"]["mpesa_callbacks"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "mpesa_callbacks_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "mpesa_callbacks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mpesa_callbacks_payment_transaction_id_fkey";
            columns: ["payment_transaction_id"];
            isOneToOne: false;
            referencedRelation: "payment_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      // Added by 0032_payment_review_and_recovery.sql. Written only by admin_resolve_payment / admin_resolve_callback.
      payment_review_events: {
        Row: {
          id: number;
          created_at: string;
          payment_transaction_id: string | null;
          callback_id: number | null;
          admin_id: string;
          decision: PaymentDecision;
          reason: string;
          receipt: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "payment_review_events_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_alerts_sent: {
        Row: { item_key: string; sent_at: string };
        Insert: { item_key: string; sent_at?: string };
        Update: never;
        Relationships: [];
      };
      live_sessions: {
        Row: {
          id: string;
          kind: "lesson" | "activity" | "hub";
          lesson_id: string | null;
          activity_id: string | null;
          hub_id: string | null;
          teacher_id: string;
          scheduled_at: string;
          duration_minutes: number;
          status: "scheduled" | "live" | "ended";
          room_name: string | null;
          started_at: string | null;
          ended_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["live_sessions"]["Row"]> & {
          kind: "lesson" | "activity" | "hub";
          teacher_id: string;
          scheduled_at: string;
          duration_minutes: number;
        };
        Update: Partial<Database["public"]["Tables"]["live_sessions"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "live_sessions_lesson_id_fkey";
            columns: ["lesson_id"];
            isOneToOne: false;
            referencedRelation: "lessons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "live_sessions_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: false;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "live_sessions_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      live_session_participants: {
        Row: {
          id: string;
          session_id: string;
          profile_id: string;
          joined_at: string;
          last_joined_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["live_session_participants"]["Row"]> & {
          session_id: string;
          profile_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["live_session_participants"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "live_session_participants_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "live_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "live_session_participants_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      // 0010_age_and_guardian_consent.sql — written by server code only.
      age_records: {
        Row: {
          profile_id: string;
          date_of_birth: string;
          guardian_email: string | null;
          consent_status: "not_required" | "pending" | "granted" | "declined";
          consent_decided_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["age_records"]["Row"]> & {
          profile_id: string;
          date_of_birth: string;
          consent_status: "not_required" | "pending" | "granted" | "declined";
        };
        Update: Partial<Database["public"]["Tables"]["age_records"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "age_records_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      guardian_consent_requests: {
        Row: {
          id: string;
          profile_id: string;
          guardian_email: string;
          token_hash: string;
          expires_at: string;
          decided_at: string | null;
          decision: "approved" | "declined" | null;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["guardian_consent_requests"]["Row"]> & {
          profile_id: string;
          guardian_email: string;
          token_hash: string;
          expires_at: string;
        };
        Update: Partial<Database["public"]["Tables"]["guardian_consent_requests"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "guardian_consent_requests_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      // 0011_messaging.sql — read by the two people in a conversation; written by server code only.
      conversations: {
        Row: {
          id: string;
          student_id: string;
          teacher_id: string;
          created_at: string;
          last_message_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["conversations"]["Row"]> & {
          student_id: string;
          teacher_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["conversations"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "conversations_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string;
          sender_id: string;
          kind: "message" | "homework" | "submission";
          body: string;
          attachment_path: string | null;
          attachment_name: string | null;
          attachment_size: number | null;
          created_at: string;
          // Set by edit_message / delete_message (0018_message_edit_delete.sql).
          edited_at: string | null;
          deleted_at: string | null;
        };
        Insert: Partial<Database["public"]["Tables"]["messages"]["Row"]> & {
          conversation_id: string;
          sender_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["messages"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      // 0029_progress_and_term_reports.sql. Read-only for browsers; written by the functions below.
      progress_entries: {
        Row: {
          id: string;
          student_id: string;
          activity_id: string | null;
          teacher_id: string | null;
          activity_title: string;
          entry_date: string;
          skill: string | null;
          level: "beyond" | "meeting" | "approaching" | "below" | null;
          note: string;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "progress_entries_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "progress_entries_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "progress_entries_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: false;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
        ];
      };
      term_reports: {
        Row: {
          id: string;
          student_id: string;
          activity_id: string | null;
          teacher_id: string | null;
          year: number;
          term: number;
          status: "draft" | "published";
          activity_title: string;
          school_name: string | null;
          activity_level: string | null;
          report_date: string;
          ratings: Json;
          remarks: string;
          published_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "term_reports_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "term_reports_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "term_reports_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: false;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
        ];
      };
      // Who loves / follows which coach (0033). Server only: no browser access, and never shown by name.
      coach_reactions: {
        Row: { profile_id: string; coach_id: string; kind: "love" | "follow"; created_at: string };
        Insert: { profile_id: string; coach_id: string; kind: "love" | "follow"; created_at?: string };
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      check_coach_approval: { Args: { p_teacher: string }; Returns: boolean }; // 0041
      // Server-only (service role) helpers from 0005_registration_codes.sql.
      auth_email_status: {
        Args: { p_email: string };
        Returns: { id: string; confirmed: boolean }[];
      };
      hit_rate_limit: {
        Args: { p_key: string; p_max: number; p_window_seconds: number };
        Returns: boolean;
      };
      issue_registration_code: {
        Args: { p_email: string; p_code_hash: string; p_ttl_seconds?: number };
        Returns: { status: "ok" | "cooldown" | "limit"; retry_after: number }[];
      };
      verify_registration_code: {
        Args: { p_email: string; p_code_hash: string };
        Returns: "ok" | "invalid" | "expired" | "locked" | "none";
      };
      // Server-only, from 0009_delete_user_identities.sql (account deletion).
      delete_user_identities: {
        Args: { p_user_id: string };
        Returns: undefined;
      };
      // Server-only, from 0010_age_and_guardian_consent.sql.
      decide_guardian_consent: {
        Args: { p_token_hash: string; p_decision: string };
        Returns: "approved" | "declined" | "used" | "expired" | "invalid";
      };
      // Server-only, from 0017_b2c_reconciliation.sql.
      create_b2c_attempt: {
        Args: { p_withdrawal_id: string };
        Returns: Database["public"]["Tables"]["withdrawal_b2c_attempts"]["Row"];
      };
      resolve_b2c_attempt: {
        Args: {
          p_attempt_id: string;
          p_conversation_id: string | null;
          p_originator_conversation_id: string | null;
          p_result_code: number | null;
          p_result_desc: string | null;
          p_provider_reference: string | null;
          p_transaction_id: string | null;
          p_raw_response: Json | null;
        };
        Returns: "accepted" | "no_op" | "superseded_recorded" | "resolved_successful" | "resolved_failed";
      };
      mark_attempt_ambiguous: {
        Args: { p_attempt_id: string; p_detail: string };
        Returns: undefined;
      };
      authorize_b2c_retry: {
        Args: { p_withdrawal_id: string; p_admin_id: string; p_reason: string };
        Returns: Database["public"]["Tables"]["withdrawal_b2c_attempts"]["Row"];
      };
      admin_resolve_withdrawal: {
        Args: {
          p_withdrawal_id: string;
          p_outcome: "successful" | "failed";
          p_admin_id: string;
          p_reason: string;
          p_provider_reference: string | null;
        };
        Returns: undefined;
      };
      claim_withdrawal_for_reconciliation: {
        Args: { p_withdrawal_id: string; p_actor: string | null; p_lease_minutes: number };
        Returns: boolean;
      };
      sweep_withdrawal_to_review: {
        Args: { p_withdrawal_id: string; p_reason: string };
        Returns: boolean;
      };
      // Server-only, from 0027_stk_reconciliation_sweep.sql.
      claim_payment_for_reconciliation: {
        Args: { p_payment_id: string; p_lease_minutes: number };
        Returns: string | null; // UUID fencing token, or null if not claimed
      };
      release_payment_reconciliation_claim: {
        Args: { p_payment_id: string; p_claim_token: string };
        Returns: boolean;
      };
      // Server-only, from 0032_payment_review_and_recovery.sql. Refusals are raised as "payment-review: <message>".
      payment_already_covered: {
        Args: { p_payment_id: string };
        Returns: boolean;
      };
      payment_attention_items: {
        Args: Record<string, never>;
        Returns: {
          item_key: string;
          kind: "payment" | "callback";
          payment_id: string | null;
          callback_id: number | null;
          reason: PaymentReviewReason | MpesaCallbackOutcome;
          opened_at: string;
          amount: number | null;
          received_amount: number | null;
          receipt: string | null;
          payer_phone: string | null;
          student_name: string | null;
          coach_name: string | null;
          activity_title: string | null;
          already_covered: boolean;
        }[];
      };
      admin_resolve_payment: {
        Args: { p_payment_id: string; p_admin_id: string; p_decision: PaymentDecision; p_reason: string; p_receipt: string | null };
        Returns: undefined;
      };
      admin_resolve_callback: {
        Args: { p_callback_id: number; p_admin_id: string; p_decision: PaymentDecision; p_reason: string; p_payment_id: string | null };
        Returns: undefined;
      };
      // Server-only, from 0011_messaging.sql. Failures are raised as "messaging:<reason>".
      age_cleared: {
        Args: { p_profile: string };
        Returns: boolean;
      };
      start_conversation_from_activity: {
        Args: { p_student: string; p_activity: string };
        Returns: string;
      };
      start_conversation_as_teacher: {
        Args: { p_teacher: string; p_student: string };
        Returns: string;
      };
      // Server-only, from 0020_profile_pictures.sql. Failures are raised as "avatar:<reason>".
      set_profile_avatar: {
        Args: { p_user: string; p_path: string };
        Returns: string | null; // the picture it replaced
      };
      clear_profile_avatar: {
        Args: { p_user: string };
        Returns: string | null; // the picture it removed
      };
      // Server-only, from 0019_student_teacher_directory.sql.
      start_conversation_as_student: {
        Args: { p_student: string; p_teacher: string };
        Returns: string;
      };
      // The approved teachers/coaches a student may discover (0021), optionally by subject/activity (0023). Keyset-paged.
      student_directory: {
        Args: {
          p_student: string;
          p_terms?: string[];
          p_limit?: number;
          p_after_name?: string | null;
          p_after_id?: string | null;
          p_teacher?: string | null;
          p_offer?: string | null;
          p_subject?: string | null;
          p_activities?: string[] | null;
        };
        Returns: {
          teacher_id: string;
          sort_name: string;
          full_name: string;
          avatar_url: string | null;
          specialty: string | null;
          bio: string | null;
          kind: string | null;
          activities: { id: string; title: string }[];
          conversation_id: string | null;
          can_message: boolean | null;
          subjects: { id: string; name: string }[];
        }[];
      };
      // Love / Follow on a coach profile (0033). null = this student may not find this coach.
      coach_reaction_summary: {
        Args: { p_student: string; p_coach: string };
        Returns: { loves: number; follows: number; loved: boolean; following: boolean } | null;
      };
      set_coach_reaction: {
        Args: { p_student: string; p_coach: string; p_kind: "love" | "follow"; p_on: boolean };
        Returns: { loves: number; follows: number; loved: boolean; following: boolean } | null;
      };
      // Adult, approved students with an active subscription to this approved teacher's activities: the
      // only students the teacher may start a conversation with. Ids only, never ages.
      messaging_teacher_startable_students: {
        Args: { p_teacher: string };
        Returns: string[];
      };
      messaging_can_send: {
        Args: { p_user: string; p_conversation: string };
        Returns: "ok" | "not_found" | "not_cleared" | "closed" | "awaiting_student";
      };
      send_message: {
        Args: {
          p_sender: string;
          p_conversation: string;
          p_body: string;
          p_kind: "message" | "homework" | "submission";
          p_attachment_path: string | null;
          p_attachment_name: string | null;
          p_attachment_size: number | null;
        };
        Returns: string;
      };
      attachment_in_use: {
        Args: { p_path: string };
        Returns: boolean;
      };
      messaging_conversation_ids: {
        Args: { p_user: string };
        Returns: string[];
      };
      delete_user_messages: {
        Args: { p_user: string };
        Returns: number;
      };
      // 0018_message_edit_delete.sql — only ever the sender's own message.
      edit_message: {
        Args: { p_user: string; p_message: string; p_body: string };
        Returns: "edited" | "unchanged";
      };
      delete_message: {
        Args: { p_user: string; p_message: string };
        Returns: string | null;
      };
      // Server-only, from 0029_progress_and_term_reports.sql. Failures are raised as "progress:<reason>".
      progress_roster: {
        Args: { p_teacher: string };
        Returns: {
          student_id: string;
          student_name: string;
          school_name: string | null;
          activity_id: string;
          activity_title: string;
          activity_type: string;
          activity_level: string | null;
        }[];
      };
      save_progress_entry: {
        Args: {
          p_teacher: string;
          p_student: string;
          p_activity: string;
          p_entry: string | null;
          p_date: string;
          p_skill: string;
          p_level: string | null;
          p_note: string;
        };
        Returns: string;
      };
      delete_progress_entry: {
        Args: { p_teacher: string; p_entry: string };
        Returns: undefined;
      };
      save_term_report: {
        Args: {
          p_teacher: string;
          p_student: string;
          p_activity: string;
          p_year: number;
          p_term: number;
          p_level: string;
          p_report_date: string;
          p_ratings: Json;
          p_remarks: string;
        };
        Returns: string;
      };
      set_term_report_published: {
        Args: { p_teacher: string; p_report: string; p_published: boolean };
        Returns: undefined;
      };
      delete_term_report_draft: {
        Args: { p_teacher: string; p_report: string };
        Returns: undefined;
      };
      delete_user_progress: {
        Args: { p_user: string };
        Returns: undefined;
      };
    };
  };
}
