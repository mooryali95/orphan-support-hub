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
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      access_request_messages: {
        Row: {
          author_id: string
          body: string
          created_at: string
          from_admin: boolean
          id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          from_admin: boolean
          id?: string
          request_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          from_admin?: boolean
          id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_request_messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "orphan_access_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      access_scope_packages: {
        Row: {
          active: boolean
          created_at: string
          description: string
          key: string
          label: string
          scopes: string[]
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description: string
          key: string
          label: string
          scopes: string[]
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string
          key?: string
          label?: string
          scopes?: string[]
          sort_order?: number
        }
        Relationships: []
      }
      access_scopes: {
        Row: {
          active: boolean
          created_at: string
          description: string
          key: string
          label: string
          sensitivity: number
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description: string
          key: string
          label: string
          sensitivity?: number
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string
          key?: string
          label?: string
          sensitivity?: number
          sort_order?: number
        }
        Relationships: []
      }
      admin_test_accounts: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          email: string
          full_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          deleted_by?: string | null
          email: string
          full_name: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string
          full_name?: string
          user_id?: string
        }
        Relationships: []
      }
      api_clients: {
        Row: {
          active: boolean
          client_key: string
          created_at: string
          created_by: string | null
          id: string
          last_import_at: string | null
          last_used_at: string | null
          name: string
          org_id: string | null
          revoked_at: string | null
          scopes: string[]
          secret_hash: string
          secret_prefix: string | null
          secret_salt: string | null
          source: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          client_key: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_import_at?: string | null
          last_used_at?: string | null
          name: string
          org_id?: string | null
          revoked_at?: string | null
          scopes?: string[]
          secret_hash: string
          secret_prefix?: string | null
          secret_salt?: string | null
          source?: string | null
        }
        Update: {
          active?: boolean
          client_key?: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_import_at?: string | null
          last_used_at?: string | null
          name?: string
          org_id?: string | null
          revoked_at?: string | null
          scopes?: string[]
          secret_hash?: string
          secret_prefix?: string | null
          secret_salt?: string | null
          source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_clients_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_clients_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "operating_platforms"
            referencedColumns: ["key"]
          },
        ]
      }
      api_import_jobs: {
        Row: {
          client_id: string | null
          created_at: string
          created_count: number
          errors: Json | null
          failed_count: number
          finished_at: string | null
          id: string
          idempotency_key: string | null
          received_count: number
          request_digest: string | null
          result: NonNullable<Json>
          source: string | null
          state: string
          updated_count: number
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          created_count?: number
          errors?: Json | null
          failed_count?: number
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          received_count?: number
          request_digest?: string | null
          result?: NonNullable<Json>
          source?: string | null
          state?: string
          updated_count?: number
        }
        Update: {
          client_id?: string | null
          created_at?: string
          created_count?: number
          errors?: Json | null
          failed_count?: number
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          received_count?: number
          request_digest?: string | null
          result?: NonNullable<Json>
          source?: string | null
          state?: string
          updated_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "api_import_jobs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      api_request_nonces: {
        Row: {
          client_id: string
          nonce: string
          seen_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          nonce: string
          seen_at?: string
        }
        Update: {
          client_id?: string
          nonce?: string
          seen_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_request_nonces_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity: string | null
          entity_id: string | null
          id: string
          meta: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity?: string | null
          entity_id?: string | null
          id?: string
          meta?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity?: string | null
          entity_id?: string | null
          id?: string
          meta?: Json | null
        }
        Relationships: []
      }
      bank_refunds: {
        Row: {
          amount: number
          bank_reference: string
          currency: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          note: string
          payment_id: string
          recorded_at: string
          recorded_by: string
          returned_on: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          bank_reference: string
          currency: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note: string
          payment_id: string
          recorded_at?: string
          recorded_by: string
          returned_on: string
          status?: string
        }
        Update: {
          amount?: number
          bank_reference?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string
          payment_id?: string
          recorded_at?: string
          recorded_by?: string
          returned_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_refunds_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      care_org_documents: {
        Row: {
          created_at: string
          file_name: string | null
          id: string
          kind: string
          mime_type: string | null
          org_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name?: string | null
          id?: string
          kind: string
          mime_type?: string | null
          org_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string | null
          id?: string
          kind?: string
          mime_type?: string | null
          org_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "care_org_documents_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      care_org_kyc: {
        Row: {
          address: string
          contact_email: string | null
          contact_phone: string | null
          country_code: string
          decision_note: string | null
          legal_name: string
          legal_rep_name: string
          legal_rep_title: string | null
          org_id: string
          registration_number: string
          reviewed_at: string | null
          reviewed_by: string | null
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          contact_email?: string | null
          contact_phone?: string | null
          country_code: string
          decision_note?: string | null
          legal_name: string
          legal_rep_name: string
          legal_rep_title?: string | null
          org_id: string
          registration_number: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          submitted_at?: string
        }
        Update: {
          address?: string
          contact_email?: string | null
          contact_phone?: string | null
          country_code?: string
          decision_note?: string | null
          legal_name?: string
          legal_rep_name?: string
          legal_rep_title?: string | null
          org_id?: string
          registration_number?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "care_org_kyc_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "care_org_kyc_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      care_organizations: {
        Row: {
          about: string | null
          city: string | null
          contact_email: string | null
          contact_phone: string | null
          country_code: string | null
          created_at: string
          id: string
          kind: string | null
          license_number: string | null
          logo_url: string | null
          name: string
          owner_id: string | null
          region: string | null
          status: Database["public"]["Enums"]["org_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          about?: string | null
          city?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          country_code?: string | null
          created_at?: string
          id?: string
          kind?: string | null
          license_number?: string | null
          logo_url?: string | null
          name: string
          owner_id?: string | null
          region?: string | null
          status?: Database["public"]["Enums"]["org_status"]
          updated_at?: string
        }
        Update: {
          about?: string | null
          city?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          country_code?: string | null
          created_at?: string
          id?: string
          kind?: string | null
          license_number?: string | null
          logo_url?: string | null
          name?: string
          owner_id?: string | null
          region?: string | null
          status?: Database["public"]["Enums"]["org_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "care_organizations_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "care_organizations_kind_fkey"
            columns: ["kind"]
            isOneToOne: false
            referencedRelation: "institution_kinds"
            referencedColumns: ["key"]
          },
        ]
      }
      cc_attribute_catalog: {
        Row: {
          allowed_purposes: string[]
          allowed_values: string[] | null
          child_sensitive: boolean
          key: string
          label_ar: string
          label_en: string
          min_level: string
          ops: string[]
          value_type: string
        }
        ComputedFields: never
        Insert: {
          allowed_purposes: string[]
          allowed_values?: string[] | null
          child_sensitive?: boolean
          key: string
          label_ar: string
          label_en: string
          min_level: string
          ops: string[]
          value_type: string
        }
        Update: {
          allowed_purposes?: string[]
          allowed_values?: string[] | null
          child_sensitive?: boolean
          key?: string
          label_ar?: string
          label_en?: string
          min_level?: string
          ops?: string[]
          value_type?: string
        }
        Relationships: []
      }
      cc_audit: {
        Row: {
          action: string
          actor: string | null
          at: string
          contact_id: string | null
          detail: NonNullable<Json>
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          contact_id?: string | null
          detail?: NonNullable<Json>
          id?: never
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          contact_id?: string | null
          detail?: NonNullable<Json>
          id?: never
        }
        Relationships: []
      }
      cc_campaign_audit: {
        Row: {
          action: string
          actor: string | null
          at: string
          campaign_id: string
          detail: NonNullable<Json>
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          campaign_id: string
          detail?: NonNullable<Json>
          id?: number
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          campaign_id?: string
          detail?: NonNullable<Json>
          id?: number
        }
        Relationships: [
          {
            foreignKeyName: "cc_campaign_audit_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cc_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_campaign_recipients: {
        Row: {
          address_hash: string | null
          arm: string
          campaign_id: string
          complaint: boolean
          contact_id: string
          country: string | null
          decided_at: string | null
          hard_bounce: boolean
          notification_id: string | null
          reason: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          address_hash?: string | null
          arm: string
          campaign_id: string
          complaint?: boolean
          contact_id: string
          country?: string | null
          decided_at?: string | null
          hard_bounce?: boolean
          notification_id?: string | null
          reason?: string | null
          state: string
        }
        Update: {
          address_hash?: string | null
          arm?: string
          campaign_id?: string
          complaint?: boolean
          contact_id?: string
          country?: string | null
          decided_at?: string | null
          hard_bounce?: boolean
          notification_id?: string | null
          reason?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cc_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_campaign_recipients_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_campaign_recipients_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
        ]
      }
      cc_campaign_templates: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          body_ar: string
          body_en: string
          channel: string
          content_hash: string
          created_at: string
          created_by: string
          editors: string[]
          ethics_ack: boolean
          id: string
          key: string
          min_level: string
          purpose: string
          review_note: string | null
          status: string
          subject_ar: string
          subject_en: string
          submitted_at: string | null
          submitted_by: string | null
          submitted_hash: string | null
          updated_at: string
          vars: string[]
          version: number
          voided_at: string | null
          cc_template_hash: string | null
        }
        ComputedFields: "cc_template_hash"
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          body_ar: string
          body_en: string
          channel?: string
          content_hash?: string
          created_at?: string
          created_by: string
          editors?: string[]
          ethics_ack?: boolean
          id?: string
          key: string
          min_level: string
          purpose: string
          review_note?: string | null
          status?: string
          subject_ar: string
          subject_en: string
          submitted_at?: string | null
          submitted_by?: string | null
          submitted_hash?: string | null
          updated_at?: string
          vars?: string[]
          version: number
          voided_at?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          body_ar?: string
          body_en?: string
          channel?: string
          content_hash?: string
          created_at?: string
          created_by?: string
          editors?: string[]
          ethics_ack?: boolean
          id?: string
          key?: string
          min_level?: string
          purpose?: string
          review_note?: string | null
          status?: string
          subject_ar?: string
          subject_en?: string
          submitted_at?: string | null
          submitted_by?: string | null
          submitted_hash?: string | null
          updated_at?: string
          vars?: string[]
          version?: number
          voided_at?: string | null
        }
        Relationships: []
      }
      cc_campaigns: {
        Row: {
          ack_bounces: number
          ack_complaints: number
          approved_at: string | null
          approved_by: string | null
          auto_paused: boolean
          batch_minutes: number
          batch_size: number
          bounce_limit_pct: number
          channel: string
          complaint_limit_pct: number
          config_hash: string
          created_at: string
          created_by: string
          editors: string[]
          finished_at: string | null
          holdout_pct: number
          id: string
          last_batch_at: string | null
          name_ar: string
          name_en: string | null
          paused_at: string | null
          paused_reason: string | null
          purpose: string
          review_note: string | null
          segment_id: string
          snapshot_id: string
          started_at: string | null
          starts_at: string
          status: string
          submitted_by: string | null
          submitted_hash: string | null
          template_id: string
          updated_at: string
          cc_campaign_build: number | null
          cc_campaign_check: string | null
          cc_campaign_hash: string | null
        }
        ComputedFields:
          | "cc_campaign_build"
          | "cc_campaign_check"
          | "cc_campaign_hash"
        Insert: {
          ack_bounces?: number
          ack_complaints?: number
          approved_at?: string | null
          approved_by?: string | null
          auto_paused?: boolean
          batch_minutes?: number
          batch_size?: number
          bounce_limit_pct?: number
          channel?: string
          complaint_limit_pct?: number
          config_hash?: string
          created_at?: string
          created_by: string
          editors?: string[]
          finished_at?: string | null
          holdout_pct?: number
          id?: string
          last_batch_at?: string | null
          name_ar: string
          name_en?: string | null
          paused_at?: string | null
          paused_reason?: string | null
          purpose: string
          review_note?: string | null
          segment_id: string
          snapshot_id: string
          started_at?: string | null
          starts_at: string
          status?: string
          submitted_by?: string | null
          submitted_hash?: string | null
          template_id: string
          updated_at?: string
        }
        Update: {
          ack_bounces?: number
          ack_complaints?: number
          approved_at?: string | null
          approved_by?: string | null
          auto_paused?: boolean
          batch_minutes?: number
          batch_size?: number
          bounce_limit_pct?: number
          channel?: string
          complaint_limit_pct?: number
          config_hash?: string
          created_at?: string
          created_by?: string
          editors?: string[]
          finished_at?: string | null
          holdout_pct?: number
          id?: string
          last_batch_at?: string | null
          name_ar?: string
          name_en?: string | null
          paused_at?: string | null
          paused_reason?: string | null
          purpose?: string
          review_note?: string | null
          segment_id?: string
          snapshot_id?: string
          started_at?: string | null
          starts_at?: string
          status?: string
          submitted_by?: string | null
          submitted_hash?: string | null
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_campaigns_segment_id_fkey"
            columns: ["segment_id"]
            isOneToOne: false
            referencedRelation: "cc_segments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_campaigns_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "cc_campaign_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_consent_events: {
        Row: {
          action: string
          actor: string | null
          at: string
          basis: string
          channel: string
          contact_id: string
          evidence: NonNullable<Json>
          id: number
          purpose: string
          source: string
          text_version: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          basis: string
          channel?: string
          contact_id: string
          evidence?: NonNullable<Json>
          id?: never
          purpose: string
          source: string
          text_version?: number | null
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          basis?: string
          channel?: string
          contact_id?: string
          evidence?: NonNullable<Json>
          id?: never
          purpose?: string
          source?: string
          text_version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cc_consent_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_consent_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "cc_consent_events_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "cc_purposes"
            referencedColumns: ["key"]
          },
        ]
      }
      cc_consent_texts: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          body_ar: string
          body_en: string
          channel: string
          created_at: string
          created_by: string
          effective_from: string | null
          id: string
          purpose: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          body_ar: string
          body_en: string
          channel?: string
          created_at?: string
          created_by: string
          effective_from?: string | null
          id?: string
          purpose: string
          version: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          body_ar?: string
          body_en?: string
          channel?: string
          created_at?: string
          created_by?: string
          effective_from?: string | null
          id?: string
          purpose?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "cc_consent_texts_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "cc_purposes"
            referencedColumns: ["key"]
          },
        ]
      }
      cc_contacts: {
        Row: {
          country: string | null
          created_at: string
          email_hash: string | null
          erased_at: string | null
          id: string
          is_sample: boolean
          kind: string
          lifecycle: string
          locale: string
          merged_into: string | null
          payer_country: string | null
          source: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          email_hash?: string | null
          erased_at?: string | null
          id?: string
          is_sample?: boolean
          kind: string
          lifecycle?: string
          locale?: string
          merged_into?: string | null
          payer_country?: string | null
          source: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          country?: string | null
          created_at?: string
          email_hash?: string | null
          erased_at?: string | null
          id?: string
          is_sample?: boolean
          kind?: string
          lifecycle?: string
          locale?: string
          merged_into?: string | null
          payer_country?: string | null
          source?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cc_contacts_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_contacts_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
        ]
      }
      cc_conversations: {
        Row: {
          category: string
          channel: string
          contact_id: string
          country: string | null
          created_at: string
          id: string
          last_message_at: string
          purpose: string
          restricted: boolean | null
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          channel: string
          contact_id: string
          country?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          purpose?: string
          restricted?: never
          subject?: string | null
        }
        Update: {
          category?: string
          channel?: string
          contact_id?: string
          country?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          purpose?: string
          restricted?: never
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cc_conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "cc_conversations_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "cc_purposes"
            referencedColumns: ["key"]
          },
        ]
      }
      cc_country_zones: {
        Row: {
          code: string
          name_en: string
          zones: string[]
        }
        ComputedFields: never
        Insert: {
          code: string
          name_en: string
          zones: string[]
        }
        Update: {
          code?: string
          name_en?: string
          zones?: string[]
        }
        Relationships: []
      }
      cc_daily_metrics: {
        Row: {
          country: string
          currency: string
          day: string
          metric: string
          value: number
        }
        ComputedFields: never
        Insert: {
          country: string
          currency?: string
          day: string
          metric: string
          value: number
        }
        Update: {
          country?: string
          currency?: string
          day?: string
          metric?: string
          value?: number
        }
        Relationships: []
      }
      cc_dsr_requests: {
        Row: {
          at: string
          contact_id: string
          id: string
          reason: string
          requested_by: string
          result: NonNullable<Json>
          type: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          contact_id: string
          id?: string
          reason: string
          requested_by: string
          result?: NonNullable<Json>
          type: string
        }
        Update: {
          at?: string
          contact_id?: string
          id?: string
          reason?: string
          requested_by?: string
          result?: NonNullable<Json>
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_dsr_requests_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_dsr_requests_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
        ]
      }
      cc_email_auth_checks: {
        Row: {
          actor: string
          at: string
          domain: string
          id: number
          note: string
          record: string
          state: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          at?: string
          domain: string
          id?: never
          note: string
          record: string
          state: string
        }
        Update: {
          actor?: string
          at?: string
          domain?: string
          id?: never
          note?: string
          record?: string
          state?: string
        }
        Relationships: []
      }
      cc_identity_links: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          type: string
          value: string
          verified_by: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          type: string
          value: string
          verified_by: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          type?: string
          value?: string
          verified_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_identity_links_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_identity_links_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
        ]
      }
      cc_intake_attempts: {
        Row: {
          at: string
          id: number
          key_hash: string
          kind: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          id?: never
          key_hash: string
          kind: string
        }
        Update: {
          at?: string
          id?: never
          key_hash?: string
          kind?: string
        }
        Relationships: []
      }
      cc_journey_enrollments: {
        Row: {
          contact_id: string
          enrolled_at: string
          entity: string
          entity_id: string
          exit_reason: string | null
          id: string
          journey_id: string
          journey_key: string
          last_step: string | null
          next_at: string | null
          sponsorship_id: string | null
          state: string
          step: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_id?: string
          enrolled_at?: string
          entity: string
          entity_id: string
          exit_reason?: string | null
          id?: string
          journey_id: string
          journey_key: string
          last_step?: string | null
          next_at?: string | null
          sponsorship_id?: string | null
          state?: string
          step?: number
          updated_at?: string
        }
        Update: {
          contact_id?: string
          enrolled_at?: string
          entity?: string
          entity_id?: string
          exit_reason?: string | null
          id?: string
          journey_id?: string
          journey_key?: string
          last_step?: string | null
          next_at?: string | null
          sponsorship_id?: string | null
          state?: string
          step?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_journey_enrollments_journey_id_fkey"
            columns: ["journey_id"]
            isOneToOne: false
            referencedRelation: "cc_journeys"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_journey_events: {
        Row: {
          at: string
          enrollment_id: string
          event: string
          id: number
          notification_id: string | null
          outcome: string | null
          step_key: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          enrollment_id: string
          event: string
          id?: number
          notification_id?: string | null
          outcome?: string | null
          step_key?: string | null
        }
        Update: {
          at?: string
          enrollment_id?: string
          event?: string
          id?: number
          notification_id?: string | null
          outcome?: string | null
          step_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cc_journey_events_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "cc_journey_enrollments"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_journey_steps: {
        Row: {
          journey_id: string
          key: string
          note: string | null
          step_no: number
          template_key: string | null
          wait_hours: number
        }
        ComputedFields: never
        Insert: {
          journey_id: string
          key: string
          note?: string | null
          step_no: number
          template_key?: string | null
          wait_hours: number
        }
        Update: {
          journey_id?: string
          key?: string
          note?: string | null
          step_no?: number
          template_key?: string | null
          wait_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: "cc_journey_steps_journey_id_fkey"
            columns: ["journey_id"]
            isOneToOne: false
            referencedRelation: "cc_journeys"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_journey_triggers: {
        Row: {
          key: string
          label_ar: string
          label_en: string
          purpose: string
          system: boolean
        }
        ComputedFields: never
        Insert: {
          key: string
          label_ar: string
          label_en: string
          purpose: string
          system: boolean
        }
        Update: {
          key?: string
          label_ar?: string
          label_en?: string
          purpose?: string
          system?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "cc_journey_triggers_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "cc_purposes"
            referencedColumns: ["key"]
          },
        ]
      }
      cc_journeys: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          content_hash: string
          created_at: string
          created_by: string | null
          editors: string[]
          ethics_ack: boolean
          id: string
          key: string
          name_ar: string
          name_en: string
          purpose: string
          review_note: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          submitted_hash: string | null
          system: boolean
          trigger: string
          updated_at: string
          version: number
          voided_at: string | null
          cc_journey_templates_ok: string | null
        }
        ComputedFields: "cc_journey_templates_ok"
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          content_hash?: string
          created_at?: string
          created_by?: string | null
          editors?: string[]
          ethics_ack?: boolean
          id?: string
          key: string
          name_ar: string
          name_en: string
          purpose: string
          review_note?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          submitted_hash?: string | null
          system?: boolean
          trigger: string
          updated_at?: string
          version: number
          voided_at?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          content_hash?: string
          created_at?: string
          created_by?: string | null
          editors?: string[]
          ethics_ack?: boolean
          id?: string
          key?: string
          name_ar?: string
          name_en?: string
          purpose?: string
          review_note?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          submitted_hash?: string | null
          system?: boolean
          trigger?: string
          updated_at?: string
          version?: number
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cc_journeys_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "cc_purposes"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "cc_journeys_trigger_fkey"
            columns: ["trigger"]
            isOneToOne: false
            referencedRelation: "cc_journey_triggers"
            referencedColumns: ["key"]
          },
        ]
      }
      cc_merge_proposals: {
        Row: {
          approved_by: string | null
          created_at: string
          decided_at: string | null
          from_contact: string
          id: string
          into_contact: string
          proposed_by: string
          reason: string
          state: string
          undo_payload: Json | null
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          decided_at?: string | null
          from_contact: string
          id?: string
          into_contact: string
          proposed_by: string
          reason: string
          state?: string
          undo_payload?: Json | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          decided_at?: string | null
          from_contact?: string
          id?: string
          into_contact?: string
          proposed_by?: string
          reason?: string
          state?: string
          undo_payload?: Json | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cc_merge_proposals_from_contact_fkey"
            columns: ["from_contact"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_merge_proposals_from_contact_fkey"
            columns: ["from_contact"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "cc_merge_proposals_into_contact_fkey"
            columns: ["into_contact"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_merge_proposals_into_contact_fkey"
            columns: ["into_contact"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
        ]
      }
      cc_messages: {
        Row: {
          at: string
          attachment_names: string[]
          author: string | null
          body: string
          body_purged_at: string | null
          channel: string
          consent_text_version: number | null
          contact_id: string
          conversation_id: string
          direction: string
          id: string
          notification_id: string | null
          provider_message_id: string | null
          purge_after: string
          purpose: string
          sender_verified: boolean
        }
        ComputedFields: never
        Insert: {
          at?: string
          attachment_names?: string[]
          author?: string | null
          body: string
          body_purged_at?: string | null
          channel: string
          consent_text_version?: number | null
          contact_id: string
          conversation_id: string
          direction: string
          id?: string
          notification_id?: string | null
          provider_message_id?: string | null
          purge_after?: string
          purpose?: string
          sender_verified?: boolean
        }
        Update: {
          at?: string
          attachment_names?: string[]
          author?: string | null
          body?: string
          body_purged_at?: string | null
          channel?: string
          consent_text_version?: number | null
          contact_id?: string
          conversation_id?: string
          direction?: string
          id?: string
          notification_id?: string | null
          provider_message_id?: string | null
          purge_after?: string
          purpose?: string
          sender_verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "cc_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "cc_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "cc_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_messages_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: true
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_messages_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "cc_purposes"
            referencedColumns: ["key"]
          },
        ]
      }
      cc_metrics_runs: {
        Row: {
          day: string
          rolled_at: string
        }
        ComputedFields: never
        Insert: {
          day: string
          rolled_at?: string
        }
        Update: {
          day?: string
          rolled_at?: string
        }
        Relationships: []
      }
      cc_notes: {
        Row: {
          at: string
          author: string
          body: string
          contact_id: string
          id: number
        }
        ComputedFields: never
        Insert: {
          at?: string
          author: string
          body: string
          contact_id: string
          id?: never
        }
        Update: {
          at?: string
          author?: string
          body?: string
          contact_id?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "cc_notes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_notes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
        ]
      }
      cc_provider_events: {
        Row: {
          address_hash: string
          at: string
          event_id: string
          provider: string
          type: string
        }
        ComputedFields: never
        Insert: {
          address_hash: string
          at?: string
          event_id: string
          provider: string
          type: string
        }
        Update: {
          address_hash?: string
          at?: string
          event_id?: string
          provider?: string
          type?: string
        }
        Relationships: []
      }
      cc_purposes: {
        Row: {
          default_basis: string
          key: string
          label_ar: string
          label_en: string
          legal_mandatory: boolean
        }
        ComputedFields: never
        Insert: {
          default_basis: string
          key: string
          label_ar: string
          label_en: string
          legal_mandatory: boolean
        }
        Update: {
          default_basis?: string
          key?: string
          label_ar?: string
          label_en?: string
          legal_mandatory?: boolean
        }
        Relationships: []
      }
      cc_reply_tokens: {
        Row: {
          conversation_id: string
          created_at: string
          expires_at: string
          hash: string
          message_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          expires_at: string
          hash: string
          message_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          expires_at?: string
          hash?: string
          message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_reply_tokens_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "cc_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_reply_tokens_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "cc_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_retention_policy: {
        Row: {
          days: number
          key: string
          label_ar: string
          label_en: string
        }
        ComputedFields: never
        Insert: {
          days: number
          key: string
          label_ar: string
          label_en: string
        }
        Update: {
          days?: number
          key?: string
          label_ar?: string
          label_en?: string
        }
        Relationships: []
      }
      cc_safeguarding_audit: {
        Row: {
          action: string
          actor: string | null
          at: string
          id: number
          reason: string | null
          subject: string | null
          ticket: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          id?: never
          reason?: string | null
          subject?: string | null
          ticket?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          id?: never
          reason?: string | null
          subject?: string | null
          ticket?: string | null
        }
        Relationships: []
      }
      cc_safeguarding_escalations: {
        Row: {
          at: string
          escalated_to: string
          id: number
          note: string
          officer: string
          reference: string | null
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          escalated_to: string
          id?: never
          note: string
          officer: string
          reference?: string | null
          ticket_id: string
        }
        Update: {
          at?: string
          escalated_to?: string
          id?: never
          note?: string
          officer?: string
          reference?: string | null
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_safeguarding_escalations_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "cc_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_safeguarding_officer_requests: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          id: string
          reason: string
          requested_at: string
          requested_by: string
          subject: string
          wants: boolean
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          id?: string
          reason: string
          requested_at?: string
          requested_by: string
          subject: string
          wants: boolean
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          id?: string
          reason?: string
          requested_at?: string
          requested_by?: string
          subject?: string
          wants?: boolean
        }
        Relationships: []
      }
      cc_safeguarding_officers: {
        Row: {
          granted_at: string
          granted_by: string
          revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          granted_by: string
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      cc_saved_replies: {
        Row: {
          active: boolean
          body_ar: string
          body_en: string | null
          country: string | null
          created_at: string
          created_by: string
          id: string
          title: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          body_ar: string
          body_en?: string | null
          country?: string | null
          created_at?: string
          created_by: string
          id?: string
          title: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          active?: boolean
          body_ar?: string
          body_en?: string | null
          country?: string | null
          created_at?: string
          created_by?: string
          id?: string
          title?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      cc_segment_members: {
        Row: {
          contact_id: string
          country: string | null
          snapshot_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          country?: string | null
          snapshot_id: string
        }
        Update: {
          contact_id?: string
          country?: string | null
          snapshot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_segment_members_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_segment_members_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "cc_segment_members_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_segment_snapshots: {
        Row: {
          country_scope: string[] | null
          frozen_at: string
          frozen_by: string
          id: string
          member_count: number
          min_level: string
          purpose: string
          rules: NonNullable<Json>
          segment_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          country_scope?: string[] | null
          frozen_at?: string
          frozen_by: string
          id?: string
          member_count: number
          min_level: string
          purpose: string
          rules: NonNullable<Json>
          segment_id: string
          version: number
        }
        Update: {
          country_scope?: string[] | null
          frozen_at?: string
          frozen_by?: string
          id?: string
          member_count?: number
          min_level?: string
          purpose?: string
          rules?: NonNullable<Json>
          segment_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "cc_segment_snapshots_segment_id_fkey"
            columns: ["segment_id"]
            isOneToOne: false
            referencedRelation: "cc_segments"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_segments: {
        Row: {
          archived_at: string | null
          country_scope: string[] | null
          created_at: string
          id: string
          min_level: string
          name_ar: string
          name_en: string | null
          owner: string
          purpose: string
          rules: NonNullable<Json>
          updated_at: string
          version: number
          cc_segment_eval: {
            contact_id: string
            country: string
            reason: string
          } | null
        }
        ComputedFields: "cc_segment_eval"
        Insert: {
          archived_at?: string | null
          country_scope?: string[] | null
          created_at?: string
          id?: string
          min_level: string
          name_ar: string
          name_en?: string | null
          owner: string
          purpose: string
          rules: NonNullable<Json>
          updated_at?: string
          version?: number
        }
        Update: {
          archived_at?: string | null
          country_scope?: string[] | null
          created_at?: string
          id?: string
          min_level?: string
          name_ar?: string
          name_en?: string | null
          owner?: string
          purpose?: string
          rules?: NonNullable<Json>
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      cc_service_templates: {
        Row: {
          active: boolean
          body_ar: string
          body_en: string
          key: string
          min_level: string
          title_ar: string
          title_en: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          body_ar: string
          body_en: string
          key: string
          min_level?: string
          title_ar: string
          title_en: string
        }
        Update: {
          active?: boolean
          body_ar?: string
          body_en?: string
          key?: string
          min_level?: string
          title_ar?: string
          title_en?: string
        }
        Relationships: []
      }
      cc_suppressions: {
        Row: {
          address_hash: string
          at: string
          channel: string
          reason: string
          scope: string
          source: string
        }
        ComputedFields: never
        Insert: {
          address_hash: string
          at?: string
          channel?: string
          reason: string
          scope: string
          source: string
        }
        Update: {
          address_hash?: string
          at?: string
          channel?: string
          reason?: string
          scope?: string
          source?: string
        }
        Relationships: []
      }
      cc_template_vars: {
        Row: {
          child: boolean
          key: string
          min_level: string
        }
        ComputedFields: never
        Insert: {
          child?: boolean
          key: string
          min_level: string
        }
        Update: {
          child?: boolean
          key?: string
          min_level?: string
        }
        Relationships: []
      }
      cc_ticket_events: {
        Row: {
          actor: string | null
          at: string
          data: NonNullable<Json>
          id: number
          ticket_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          at?: string
          data?: NonNullable<Json>
          id?: never
          ticket_id: string
          type: string
        }
        Update: {
          actor?: string | null
          at?: string
          data?: NonNullable<Json>
          id?: never
          ticket_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_ticket_events_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "cc_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_tickets: {
        Row: {
          assignee: string | null
          category: string
          close_reason: string | null
          conversation_id: string
          country: string | null
          created_at: string
          escalated_at: string | null
          first_responded_at: string | null
          first_response_due: string
          id: string
          merged_into: string | null
          priority: string
          resolve_due: string
          resolved_at: string | null
          status: string
          updated_at: string
          cc_ticket_breach: Json | null
          cc_ticket_open_check: undefined | null
        }
        ComputedFields: "cc_ticket_breach" | "cc_ticket_open_check"
        Insert: {
          assignee?: string | null
          category: string
          close_reason?: string | null
          conversation_id: string
          country?: string | null
          created_at?: string
          escalated_at?: string | null
          first_responded_at?: string | null
          first_response_due: string
          id?: string
          merged_into?: string | null
          priority?: string
          resolve_due: string
          resolved_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          assignee?: string | null
          category?: string
          close_reason?: string | null
          conversation_id?: string
          country?: string | null
          created_at?: string
          escalated_at?: string | null
          first_responded_at?: string | null
          first_response_due?: string
          id?: string
          merged_into?: string | null
          priority?: string
          resolve_due?: string
          resolved_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cc_tickets_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: true
            referencedRelation: "cc_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_tickets_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "cc_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      cc_tone_rules: {
        Row: {
          category: string
          ord: number
          phrase: string
        }
        ComputedFields: never
        Insert: {
          category: string
          ord: number
          phrase: string
        }
        Update: {
          category?: string
          ord?: number
          phrase?: string
        }
        Relationships: []
      }
      cc_unsubscribe_tokens: {
        Row: {
          created_at: string
          origin: string
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          origin: string
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          origin?: string
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      child_access_log: {
        Row: {
          country_code: string | null
          id: string
          orphan_id: string
          scopes: string[]
          viewed_at: string
          viewer_id: string
          viewer_kind: string
        }
        ComputedFields: never
        Insert: {
          country_code?: string | null
          id?: string
          orphan_id: string
          scopes?: string[]
          viewed_at?: string
          viewer_id: string
          viewer_kind?: string
        }
        Update: {
          country_code?: string | null
          id?: string
          orphan_id?: string
          scopes?: string[]
          viewed_at?: string
          viewer_id?: string
          viewer_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_access_log_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_access_log_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      child_profile_audit: {
        Row: {
          action: string
          actor: string | null
          at: string
          detail: NonNullable<Json>
          grant_id: string | null
          id: number
          orphan_id: string | null
          reason: string | null
          request_id: string | null
          section: string | null
          viewer_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          detail?: NonNullable<Json>
          grant_id?: string | null
          id?: number
          orphan_id?: string | null
          reason?: string | null
          request_id?: string | null
          section?: string | null
          viewer_id?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          detail?: NonNullable<Json>
          grant_id?: string | null
          id?: number
          orphan_id?: string | null
          reason?: string | null
          request_id?: string | null
          section?: string | null
          viewer_id?: string | null
        }
        Relationships: []
      }
      child_profile_entries: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          entry_date: string
          id: string
          orphan_id: string
          section: string
          settle_note: string | null
          settled_at: string | null
          settled_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          entry_date?: string
          id?: string
          orphan_id: string
          section: string
          settle_note?: string | null
          settled_at?: string | null
          settled_by?: string | null
          status?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          entry_date?: string
          id?: string
          orphan_id?: string
          section?: string
          settle_note?: string | null
          settled_at?: string | null
          settled_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_profile_entries_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_profile_entries_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      child_profile_grants: {
        Row: {
          expires_at: string | null
          granted_at: string
          granted_by: string
          id: string
          orphan_id: string
          reason: string
          renewed_from: string | null
          request_id: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          section: string
          tags: string[]
          viewer_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          granted_at?: string
          granted_by: string
          id?: string
          orphan_id: string
          reason: string
          renewed_from?: string | null
          request_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          section: string
          tags?: string[]
          viewer_id: string
        }
        Update: {
          expires_at?: string | null
          granted_at?: string
          granted_by?: string
          id?: string
          orphan_id?: string
          reason?: string
          renewed_from?: string | null
          request_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          section?: string
          tags?: string[]
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_profile_grants_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_profile_grants_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "child_profile_grants_renewed_from_fkey"
            columns: ["renewed_from"]
            isOneToOne: false
            referencedRelation: "child_profile_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_profile_grants_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "child_profile_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_profile_grants_section_fkey"
            columns: ["section"]
            isOneToOne: false
            referencedRelation: "child_profile_sections"
            referencedColumns: ["section"]
          },
        ]
      }
      child_profile_photo_proposals: {
        Row: {
          expires_at: string
          grant_id: string | null
          id: string
          orphan_id: string
          proposed_at: string
          proposed_by: string
          reason: string
          request_id: string | null
          settle_reason: string | null
          settled_at: string | null
          settled_by: string | null
          status: string
          tags: string[]
          viewer_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          grant_id?: string | null
          id?: string
          orphan_id: string
          proposed_at?: string
          proposed_by: string
          reason: string
          request_id?: string | null
          settle_reason?: string | null
          settled_at?: string | null
          settled_by?: string | null
          status?: string
          tags?: string[]
          viewer_id: string
        }
        Update: {
          expires_at?: string
          grant_id?: string | null
          id?: string
          orphan_id?: string
          proposed_at?: string
          proposed_by?: string
          reason?: string
          request_id?: string | null
          settle_reason?: string | null
          settled_at?: string | null
          settled_by?: string | null
          status?: string
          tags?: string[]
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_profile_photo_proposals_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "child_profile_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_profile_photo_proposals_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_profile_photo_proposals_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "child_profile_photo_proposals_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "child_profile_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      child_profile_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          orphan_id: string
          reason: string
          requester_id: string
          section: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          orphan_id: string
          reason: string
          requester_id: string
          section: string
          status?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          orphan_id?: string
          reason?: string
          requester_id?: string
          section?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_profile_requests_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_profile_requests_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "child_profile_requests_section_fkey"
            columns: ["section"]
            isOneToOne: false
            referencedRelation: "child_profile_sections"
            referencedColumns: ["section"]
          },
        ]
      }
      child_profile_sections: {
        Row: {
          level: string
          section: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          level?: string
          section: string
          sort_order: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          level?: string
          section?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      child_updates: {
        Row: {
          caption_ar: string
          caption_en: string | null
          country_code: string
          created_at: string
          duration_seconds: number | null
          guardian_consent: boolean
          id: string
          kind: string
          orphan_id: string
          poster_path: string | null
          reject_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          storage_path: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          caption_ar: string
          caption_en?: string | null
          country_code: string
          created_at?: string
          duration_seconds?: number | null
          guardian_consent?: boolean
          id?: string
          kind: string
          orphan_id: string
          poster_path?: string | null
          reject_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          storage_path?: string | null
          uploaded_by?: string | null
        }
        Update: {
          caption_ar?: string
          caption_en?: string | null
          country_code?: string
          created_at?: string
          duration_seconds?: number | null
          guardian_consent?: boolean
          id?: string
          kind?: string
          orphan_id?: string
          poster_path?: string | null
          reject_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          storage_path?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "child_updates_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_updates_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      child_viewer_tags: {
        Row: {
          id: string
          reason: string
          revoked_at: string | null
          revoked_by: string | null
          set_at: string
          set_by: string
          tag: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          reason: string
          revoked_at?: string | null
          revoked_by?: string | null
          set_at?: string
          set_by: string
          tag: string
          user_id: string
        }
        Update: {
          id?: string
          reason?: string
          revoked_at?: string | null
          revoked_by?: string | null
          set_at?: string
          set_by?: string
          tag?: string
          user_id?: string
        }
        Relationships: []
      }
      countries: {
        Row: {
          code: string
          created_at: string
          currency: string | null
          emergency_note: string | null
          in_network: boolean
          live_focus: boolean
          name_ar: string
          name_local: string | null
          sort_order: number
          status: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          currency?: string | null
          emergency_note?: string | null
          in_network?: boolean
          live_focus?: boolean
          name_ar: string
          name_local?: string | null
          sort_order?: number
          status?: string
        }
        Update: {
          code?: string
          created_at?: string
          currency?: string | null
          emergency_note?: string | null
          in_network?: boolean
          live_focus?: boolean
          name_ar?: string
          name_local?: string | null
          sort_order?: number
          status?: string
        }
        Relationships: []
      }
      country_data_sources: {
        Row: {
          changed_at: string
          changed_by: string | null
          country_code: string
          office_mode: string
          office_source: string | null
          stale_after_days: number
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          country_code: string
          office_mode?: string
          office_source?: string | null
          stale_after_days?: number
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          country_code?: string
          office_mode?: string
          office_source?: string | null
          stale_after_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "country_data_sources_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: true
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "country_data_sources_office_source_fkey"
            columns: ["office_source"]
            isOneToOne: false
            referencedRelation: "operating_platforms"
            referencedColumns: ["key"]
          },
        ]
      }
      country_regions: {
        Row: {
          active: boolean
          country_code: string
          created_at: string
          created_by: string | null
          geo_id: string | null
          id: string
          name_ar: string
          name_local: string | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          country_code: string
          created_at?: string
          created_by?: string | null
          geo_id?: string | null
          id?: string
          name_ar: string
          name_local?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          country_code?: string
          created_at?: string
          created_by?: string | null
          geo_id?: string | null
          id?: string
          name_ar?: string
          name_local?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "country_regions_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      country_staff: {
        Row: {
          added_by: string | null
          country_code: string
          created_at: string
          mfa_grace_until: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          country_code: string
          created_at?: string
          mfa_grace_until?: string
          role: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          country_code?: string
          created_at?: string
          mfa_grace_until?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "country_staff_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      data_alerts: {
        Row: {
          code: string
          country_code: string | null
          created_at: string
          detail: NonNullable<Json>
          field: string
          hits: number
          id: string
          note: string | null
          orphan_id: string | null
          raised_by: string | null
          resolved_at: string | null
          resolved_by: string | null
          role: string | null
          severity: string
          source: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          country_code?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          field: string
          hits?: number
          id?: string
          note?: string | null
          orphan_id?: string | null
          raised_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          role?: string | null
          severity: string
          source?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Update: {
          code?: string
          country_code?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          field?: string
          hits?: number
          id?: string
          note?: string | null
          orphan_id?: string | null
          raised_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          role?: string | null
          severity?: string
          source?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "data_alerts_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "data_alerts_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_alerts_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      data_conflicts: {
        Row: {
          created_at: string
          current_value: Json | null
          field: string
          id: string
          kind: string
          office_value: Json | null
          orphan_id: string
          proposed_value: Json | null
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          risk: string
          status: string
          updated_at: string
          wamy_value: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_value?: Json | null
          field: string
          id?: string
          kind: string
          office_value?: Json | null
          orphan_id: string
          proposed_value?: Json | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          risk: string
          status?: string
          updated_at?: string
          wamy_value?: Json | null
        }
        Update: {
          created_at?: string
          current_value?: Json | null
          field?: string
          id?: string
          kind?: string
          office_value?: Json | null
          orphan_id?: string
          proposed_value?: Json | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          risk?: string
          status?: string
          updated_at?: string
          wamy_value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "data_conflicts_field_fkey"
            columns: ["field"]
            isOneToOne: false
            referencedRelation: "field_authority"
            referencedColumns: ["field"]
          },
          {
            foreignKeyName: "data_conflicts_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_conflicts_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      data_retention_policy: {
        Row: {
          basis: Database["public"]["Enums"]["processing_basis"]
          entity: string
          note: string
          retain_months: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          basis: Database["public"]["Enums"]["processing_basis"]
          entity: string
          note: string
          retain_months?: number | null
          updated_at?: string
        }
        Update: {
          basis?: Database["public"]["Enums"]["processing_basis"]
          entity?: string
          note?: string
          retain_months?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      desk_drafts: {
        Row: {
          country_code: string
          created_at: string
          entry: NonNullable<Json>
          expires_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          country_code: string
          created_at?: string
          entry?: NonNullable<Json>
          expires_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          country_code?: string
          created_at?: string
          entry?: NonNullable<Json>
          expires_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      disbursements: {
        Row: {
          amount: number
          announced_at: string | null
          batch_id: string
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          currency: string
          delivered_at: string | null
          delivery_note: string | null
          delivery_proof_etag: string | null
          delivery_proof_object: string | null
          delivery_proof_path: string | null
          guest_support_id: string | null
          handed_amount: number | null
          handed_at: string | null
          handed_by: string | null
          handed_currency: string | null
          handed_on: string | null
          handover_problem: string | null
          id: string
          note: string | null
          org_id: string | null
          orphan_id: string | null
          payment_id: string | null
          period_end: string | null
          period_start: string | null
          problem_at: string | null
          proof_url: string | null
          reference: string | null
          returned_on: string | null
          returned_ref: string | null
          slip_etag: string | null
          slip_object: string | null
          slip_path: string | null
          slip_refused_reason: string | null
          sponsorship_id: string
          status: string
          transferred_on: string
          waiting_at: string | null
          waiting_by: string | null
          waiting_reason: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          announced_at?: string | null
          batch_id: string
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          delivered_at?: string | null
          delivery_note?: string | null
          delivery_proof_etag?: string | null
          delivery_proof_object?: string | null
          delivery_proof_path?: string | null
          guest_support_id?: string | null
          handed_amount?: number | null
          handed_at?: string | null
          handed_by?: string | null
          handed_currency?: string | null
          handed_on?: string | null
          handover_problem?: string | null
          id?: string
          note?: string | null
          org_id?: string | null
          orphan_id?: string | null
          payment_id?: string | null
          period_end?: string | null
          period_start?: string | null
          problem_at?: string | null
          proof_url?: string | null
          reference?: string | null
          returned_on?: string | null
          returned_ref?: string | null
          slip_etag?: string | null
          slip_object?: string | null
          slip_path?: string | null
          slip_refused_reason?: string | null
          sponsorship_id: string
          status?: string
          transferred_on: string
          waiting_at?: string | null
          waiting_by?: string | null
          waiting_reason?: string | null
        }
        Update: {
          amount?: number
          announced_at?: string | null
          batch_id?: string
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          delivered_at?: string | null
          delivery_note?: string | null
          delivery_proof_etag?: string | null
          delivery_proof_object?: string | null
          delivery_proof_path?: string | null
          guest_support_id?: string | null
          handed_amount?: number | null
          handed_at?: string | null
          handed_by?: string | null
          handed_currency?: string | null
          handed_on?: string | null
          handover_problem?: string | null
          id?: string
          note?: string | null
          org_id?: string | null
          orphan_id?: string | null
          payment_id?: string | null
          period_end?: string | null
          period_start?: string | null
          problem_at?: string | null
          proof_url?: string | null
          reference?: string | null
          returned_on?: string | null
          returned_ref?: string | null
          slip_etag?: string | null
          slip_object?: string | null
          slip_path?: string | null
          slip_refused_reason?: string | null
          sponsorship_id?: string
          status?: string
          transferred_on?: string
          waiting_at?: string | null
          waiting_by?: string | null
          waiting_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "disbursements_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "transfer_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disbursements_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disbursements_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disbursements_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disbursements_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "disbursements_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disbursements_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "disbursements_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_runs: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          error_kind: string | null
          failed: number
          id: string
          job: string
          ok: boolean
          provider: string | null
          schema_ready: boolean
          sent: number
          skipped: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          error_kind?: string | null
          failed?: number
          id?: string
          job?: string
          ok?: boolean
          provider?: string | null
          schema_ready?: boolean
          sent?: number
          skipped?: number
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          error_kind?: string | null
          failed?: number
          id?: string
          job?: string
          ok?: boolean
          provider?: string | null
          schema_ready?: boolean
          sent?: number
          skipped?: number
        }
        Relationships: []
      }
      donor_entities: {
        Row: {
          country: string | null
          created_at: string
          created_by: string
          entity_type: string
          id: string
          name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          created_by: string
          entity_type?: string
          id?: string
          name: string
          status?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          created_by?: string
          entity_type?: string
          id?: string
          name?: string
          status?: string
        }
        Relationships: []
      }
      donor_member_invites: {
        Row: {
          created_at: string
          email: string
          entity_id: string
          expires_at: string
          invited_by: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          entity_id: string
          expires_at?: string
          invited_by?: string | null
          role: string
        }
        Update: {
          created_at?: string
          email?: string
          entity_id?: string
          expires_at?: string
          invited_by?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "donor_member_invites_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "donor_entities"
            referencedColumns: ["id"]
          },
        ]
      }
      donor_members: {
        Row: {
          entity_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          entity_id: string
          role?: string
          user_id: string
        }
        Update: {
          entity_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "donor_members_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "donor_entities"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollment_roles: {
        Row: {
          approval: string
          approved_at: string | null
          approved_by: string | null
          assigned_at: string
          assigned_by: string | null
          consent_at: string | null
          consent_document: string | null
          decision_note: string | null
          ended_at: string | null
          enrollment_id: string
          expires_at: string | null
          id: string
          note: string | null
          person_contact: string | null
          person_id: string | null
          person_name: string | null
          role: Database["public"]["Enums"]["enrollment_role"]
        }
        ComputedFields: never
        Insert: {
          approval: string
          approved_at?: string | null
          approved_by?: string | null
          assigned_at?: string
          assigned_by?: string | null
          consent_at?: string | null
          consent_document?: string | null
          decision_note?: string | null
          ended_at?: string | null
          enrollment_id: string
          expires_at?: string | null
          id?: string
          note?: string | null
          person_contact?: string | null
          person_id?: string | null
          person_name?: string | null
          role: Database["public"]["Enums"]["enrollment_role"]
        }
        Update: {
          approval?: string
          approved_at?: string | null
          approved_by?: string | null
          assigned_at?: string
          assigned_by?: string | null
          consent_at?: string | null
          consent_document?: string | null
          decision_note?: string | null
          ended_at?: string | null
          enrollment_id?: string
          expires_at?: string | null
          id?: string
          note?: string | null
          person_contact?: string | null
          person_id?: string | null
          person_name?: string | null
          role?: Database["public"]["Enums"]["enrollment_role"]
        }
        Relationships: [
          {
            foreignKeyName: "enrollment_roles_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "program_enrollments"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollment_units: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          enrollment_id: string
          evidence: string | null
          id: string
          note: string | null
          status: Database["public"]["Enums"]["unit_progress"]
          submitted_at: string | null
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          enrollment_id: string
          evidence?: string | null
          id?: string
          note?: string | null
          status?: Database["public"]["Enums"]["unit_progress"]
          submitted_at?: string | null
          unit_id: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          enrollment_id?: string
          evidence?: string | null
          id?: string
          note?: string | null
          status?: Database["public"]["Enums"]["unit_progress"]
          submitted_at?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollment_units_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "program_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollment_units_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "program_units"
            referencedColumns: ["id"]
          },
        ]
      }
      field_authority: {
        Row: {
          field: string
          field_group: string
          orphan_column: string | null
          owner: string
          risk: string
          sort_order: number
          verifier: string | null
        }
        ComputedFields: never
        Insert: {
          field: string
          field_group: string
          orphan_column?: string | null
          owner: string
          risk: string
          sort_order?: number
          verifier?: string | null
        }
        Update: {
          field?: string
          field_group?: string
          orphan_column?: string | null
          owner?: string
          risk?: string
          sort_order?: number
          verifier?: string | null
        }
        Relationships: []
      }
      fund_allocation_audit: {
        Row: {
          action: string
          actor: string | null
          allocation_id: string | null
          at: string
          detail: NonNullable<Json>
          id: number
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          allocation_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
          reason?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          allocation_id?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
          reason?: string | null
        }
        Relationships: []
      }
      fund_allocation_import_rows: {
        Row: {
          allocation_id: string | null
          batch_key: string
          code: string
          row_hash: string
          row_no: number
        }
        ComputedFields: never
        Insert: {
          allocation_id?: string | null
          batch_key: string
          code: string
          row_hash: string
          row_no: number
        }
        Update: {
          allocation_id?: string | null
          batch_key?: string
          code?: string
          row_hash?: string
          row_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "fund_allocation_import_rows_allocation_id_fkey"
            columns: ["allocation_id"]
            isOneToOne: false
            referencedRelation: "fund_allocations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fund_allocation_import_rows_batch_key_fkey"
            columns: ["batch_key"]
            isOneToOne: false
            referencedRelation: "fund_allocation_imports"
            referencedColumns: ["batch_key"]
          },
        ]
      }
      fund_allocation_imports: {
        Row: {
          batch_key: string
          country_code: string
          rows_created: number
          rows_total: number
          uploaded_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          batch_key: string
          country_code: string
          rows_created: number
          rows_total: number
          uploaded_at?: string
          uploaded_by: string
        }
        Update: {
          batch_key?: string
          country_code?: string
          rows_created?: number
          rows_total?: number
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "fund_allocation_imports_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      fund_allocation_parts: {
        Row: {
          allocation_id: string
          amount: number
          payment_id: string
        }
        ComputedFields: never
        Insert: {
          allocation_id: string
          amount: number
          payment_id: string
        }
        Update: {
          allocation_id?: string
          amount?: number
          payment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fund_allocation_parts_allocation_id_fkey"
            columns: ["allocation_id"]
            isOneToOne: false
            referencedRelation: "fund_allocations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fund_allocation_parts_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      fund_allocations: {
        Row: {
          amount: number
          approve_reason: string | null
          approved_at: string | null
          approved_by: string | null
          country_code: string
          currency: string
          description: string
          evidence_ref: string | null
          fund_level: string
          id: string
          method: string
          office_id: string | null
          orphan_id: string | null
          place_label: string
          recorded_at: string
          recorded_by: string
          region: string | null
          source_id: string
          source_kind: string
          spent_on: string
          status: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          approve_reason?: string | null
          approved_at?: string | null
          approved_by?: string | null
          country_code: string
          currency: string
          description: string
          evidence_ref?: string | null
          fund_level: string
          id?: string
          method: string
          office_id?: string | null
          orphan_id?: string | null
          place_label: string
          recorded_at?: string
          recorded_by: string
          region?: string | null
          source_id: string
          source_kind: string
          spent_on: string
          status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          approve_reason?: string | null
          approved_at?: string | null
          approved_by?: string | null
          country_code?: string
          currency?: string
          description?: string
          evidence_ref?: string | null
          fund_level?: string
          id?: string
          method?: string
          office_id?: string | null
          orphan_id?: string | null
          place_label?: string
          recorded_at?: string
          recorded_by?: string
          region?: string | null
          source_id?: string
          source_kind?: string
          spent_on?: string
          status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fund_allocations_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "fund_allocations_office_id_fkey"
            columns: ["office_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fund_allocations_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fund_allocations_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      fx_rates: {
        Row: {
          as_of: string
          base: string
          created_at: string
          created_by: string | null
          id: string
          indicative: boolean
          quote: string
          rate: number
          source: string
        }
        ComputedFields: never
        Insert: {
          as_of: string
          base: string
          created_at?: string
          created_by?: string | null
          id?: string
          indicative?: boolean
          quote: string
          rate: number
          source: string
        }
        Update: {
          as_of?: string
          base?: string
          created_at?: string
          created_by?: string | null
          id?: string
          indicative?: boolean
          quote?: string
          rate?: number
          source?: string
        }
        Relationships: []
      }
      gift_dedications: {
        Row: {
          created_at: string
          guest_support_id: string | null
          id: string
          pledge_id: string | null
          relation: string
          sponsorship_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_support_id?: string | null
          id?: string
          pledge_id?: string | null
          relation: string
          sponsorship_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          guest_support_id?: string | null
          id?: string
          pledge_id?: string | null
          relation?: string
          sponsorship_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_dedications_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_dedications_pledge_id_fkey"
            columns: ["pledge_id"]
            isOneToOne: false
            referencedRelation: "support_pledges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_dedications_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "gift_dedications_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      guardian_e_consents: {
        Row: {
          created_at: string
          decision: string
          id: string
          orphan_id: string
          statement: string
          subject: string
          subject_ref: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision: string
          id?: string
          orphan_id: string
          statement: string
          subject: string
          subject_ref?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          decision?: string
          id?: string
          orphan_id?: string
          statement?: string
          subject?: string
          subject_ref?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guardian_e_consents_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guardian_e_consents_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      guest_claim_email_proofs: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          guest_support_id: string
          id: string
          send_id: string | null
          token_hash: string
          user_id: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          guest_support_id: string
          id?: string
          send_id?: string | null
          token_hash: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          guest_support_id?: string
          id?: string
          send_id?: string | null
          token_hash?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guest_claim_email_proofs_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_claim_email_proofs_token_hash_fkey"
            columns: ["token_hash"]
            isOneToOne: false
            referencedRelation: "guest_claim_tokens"
            referencedColumns: ["token_hash"]
          },
        ]
      }
      guest_claim_sends: {
        Row: {
          email: string
          id: string
          sent_at: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: string
          sent_at?: string
          token_hash: string
        }
        Update: {
          email?: string
          id?: string
          sent_at?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_claim_sends_token_hash_fkey"
            columns: ["token_hash"]
            isOneToOne: false
            referencedRelation: "guest_claim_tokens"
            referencedColumns: ["token_hash"]
          },
        ]
      }
      guest_claim_tokens: {
        Row: {
          attempts: number
          created_at: string
          expires_at: string
          first_send_at: string | null
          guest_support_id: string
          purpose: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          expires_at: string
          first_send_at?: string | null
          guest_support_id: string
          purpose?: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          expires_at?: string
          first_send_at?: string | null
          guest_support_id?: string
          purpose?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guest_claim_tokens_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_claim_transfers: {
        Row: {
          account_hint: string
          created_at: string
          guest_support_id: string
          id: string
          ip_hash: string | null
          payer_email_hash: string
          payer_hint: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_hint: string
          created_at?: string
          guest_support_id: string
          id?: string
          ip_hash?: string | null
          payer_email_hash: string
          payer_hint: string
          user_id?: string | null
        }
        Update: {
          account_hint?: string
          created_at?: string
          guest_support_id?: string
          id?: string
          ip_hash?: string | null
          payer_email_hash?: string
          payer_hint?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guest_claim_transfers_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_mail_optouts: {
        Row: {
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
        }
        Update: {
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      guest_mail_stop_tokens: {
        Row: {
          created_at: string
          email: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          token_hash: string
        }
        Update: {
          created_at?: string
          email?: string
          token_hash?: string
        }
        Relationships: []
      }
      guest_refund_events: {
        Row: {
          at: string
          backfilled: boolean
          full_refund: boolean
          guest_id: string
          id: number
          refunded_total: number
        }
        ComputedFields: never
        Insert: {
          at?: string
          backfilled?: boolean
          full_refund: boolean
          guest_id: string
          id?: number
          refunded_total: number
        }
        Update: {
          at?: string
          backfilled?: boolean
          full_refund?: boolean
          guest_id?: string
          id?: number
          refunded_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "guest_refund_events_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_review_log: {
        Row: {
          guest_id: string
          id: number
          note: string | null
          refunded_amount: number
          review_reason: string | null
          reviewed_at: string
          reviewed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          guest_id: string
          id?: number
          note?: string | null
          refunded_amount?: number
          review_reason?: string | null
          reviewed_at: string
          reviewed_by?: string | null
          status: string
        }
        Update: {
          guest_id?: string
          id?: number
          note?: string | null
          refunded_amount?: number
          review_reason?: string | null
          reviewed_at?: string
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_review_log_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_supports: {
        Row: {
          amount: number
          charges_count: number
          claim_channel: string | null
          claim_deadline: string | null
          claimed_at: string | null
          claimed_by: string | null
          country_code: string
          created_at: string
          currency: string
          display_amount: number | null
          display_as_of: string | null
          display_currency: string | null
          display_rate: number | null
          fund_level: string | null
          fund_office_id: string | null
          group_id: string | null
          id: string
          ip_hash: string | null
          kind: string
          next_charge_at: string | null
          org_id: string | null
          orphan_id: string | null
          paid_amount: number | null
          paid_at: string | null
          paid_currency: string | null
          payer_country: string | null
          payer_country_source: string | null
          payer_email: string | null
          payer_phone_e164: string | null
          pledge_id: string | null
          provider: string | null
          provider_checkout_id: string | null
          provider_customer_id: string | null
          provider_payment_id: string | null
          provider_subscription_id: string | null
          receipt_no: string | null
          recurring: boolean
          refunded_amount: number
          region: string | null
          reserved_until: string | null
          review_note: string | null
          review_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          route_method: string | null
          route_version: number | null
          sponsorship_id: string | null
          started_by: string | null
          status: string
          status_before_dispute: string | null
          sub_stop_attempts: number
          sub_stop_error: string | null
          sub_stop_state: string | null
          subscription_status: string | null
          subscription_status_at: string | null
          support_kind: string
          target_type: string
          updated_at: string
          admin_guest_row: Json | null
        }
        ComputedFields: "admin_guest_row"
        Insert: {
          amount: number
          charges_count?: number
          claim_channel?: string | null
          claim_deadline?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          country_code: string
          created_at?: string
          currency: string
          display_amount?: number | null
          display_as_of?: string | null
          display_currency?: string | null
          display_rate?: number | null
          fund_level?: string | null
          fund_office_id?: string | null
          group_id?: string | null
          id?: string
          ip_hash?: string | null
          kind?: string
          next_charge_at?: string | null
          org_id?: string | null
          orphan_id?: string | null
          paid_amount?: number | null
          paid_at?: string | null
          paid_currency?: string | null
          payer_country?: string | null
          payer_country_source?: string | null
          payer_email?: string | null
          payer_phone_e164?: string | null
          pledge_id?: string | null
          provider?: string | null
          provider_checkout_id?: string | null
          provider_customer_id?: string | null
          provider_payment_id?: string | null
          provider_subscription_id?: string | null
          receipt_no?: string | null
          recurring?: boolean
          refunded_amount?: number
          region?: string | null
          reserved_until?: string | null
          review_note?: string | null
          review_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          route_method?: string | null
          route_version?: number | null
          sponsorship_id?: string | null
          started_by?: string | null
          status?: string
          status_before_dispute?: string | null
          sub_stop_attempts?: number
          sub_stop_error?: string | null
          sub_stop_state?: string | null
          subscription_status?: string | null
          subscription_status_at?: string | null
          support_kind: string
          target_type: string
          updated_at?: string
        }
        Update: {
          amount?: number
          charges_count?: number
          claim_channel?: string | null
          claim_deadline?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          country_code?: string
          created_at?: string
          currency?: string
          display_amount?: number | null
          display_as_of?: string | null
          display_currency?: string | null
          display_rate?: number | null
          fund_level?: string | null
          fund_office_id?: string | null
          group_id?: string | null
          id?: string
          ip_hash?: string | null
          kind?: string
          next_charge_at?: string | null
          org_id?: string | null
          orphan_id?: string | null
          paid_amount?: number | null
          paid_at?: string | null
          paid_currency?: string | null
          payer_country?: string | null
          payer_country_source?: string | null
          payer_email?: string | null
          payer_phone_e164?: string | null
          pledge_id?: string | null
          provider?: string | null
          provider_checkout_id?: string | null
          provider_customer_id?: string | null
          provider_payment_id?: string | null
          provider_subscription_id?: string | null
          receipt_no?: string | null
          recurring?: boolean
          refunded_amount?: number
          region?: string | null
          reserved_until?: string | null
          review_note?: string | null
          review_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          route_method?: string | null
          route_version?: number | null
          sponsorship_id?: string | null
          started_by?: string | null
          status?: string
          status_before_dispute?: string | null
          sub_stop_attempts?: number
          sub_stop_error?: string | null
          sub_stop_state?: string | null
          subscription_status?: string | null
          subscription_status_at?: string | null
          support_kind?: string
          target_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_supports_fund_office_id_fkey"
            columns: ["fund_office_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_supports_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_supports_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "guest_supports_pledge_id_fkey"
            columns: ["pledge_id"]
            isOneToOne: false
            referencedRelation: "support_pledges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_supports_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "guest_supports_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      institution_kinds: {
        Row: {
          active: boolean
          key: string
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          key: string
          label: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          key?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      intake_country_exceptions: {
        Row: {
          country_code: string
          id: string
          org_id: string
          reason: string
          recorded_at: string
          recorded_by: string
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
        }
        ComputedFields: never
        Insert: {
          country_code: string
          id?: string
          org_id: string
          reason: string
          recorded_at?: string
          recorded_by: string
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
        }
        Update: {
          country_code?: string
          id?: string
          org_id?: string
          reason?: string
          recorded_at?: string
          recorded_by?: string
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "intake_country_exceptions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      integrity_discrepancies: {
        Row: {
          changes: NonNullable<Json>
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          orphan_id: string
          source: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          changes: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          orphan_id: string
          source?: string | null
          status?: string
        }
        Update: {
          changes?: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          orphan_id?: string
          source?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "integrity_discrepancies_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integrity_discrepancies_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      integrity_log: {
        Row: {
          actor: string | null
          at: string
          detail: NonNullable<Json>
          hash: string
          id: number
          kind: string
          orphan_id: string | null
          prev_hash: string
          source: string | null
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          at?: string
          detail?: NonNullable<Json>
          hash?: string
          id?: number
          kind: string
          orphan_id?: string | null
          prev_hash?: string
          source?: string | null
        }
        Update: {
          actor?: string | null
          at?: string
          detail?: NonNullable<Json>
          hash?: string
          id?: number
          kind?: string
          orphan_id?: string | null
          prev_hash?: string
          source?: string | null
        }
        Relationships: []
      }
      invoice_counters: {
        Row: {
          last_no: number
          year: number
        }
        ComputedFields: never
        Insert: {
          last_no: number
          year: number
        }
        Update: {
          last_no?: number
          year?: number
        }
        Relationships: []
      }
      launch_attestations: {
        Row: {
          actor: string
          at: string
          drill_on: string | null
          id: number
          item: string
          note: string
          state: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          at?: string
          drill_on?: string | null
          id?: number
          item: string
          note: string
          state: string
        }
        Update: {
          actor?: string
          at?: string
          drill_on?: string | null
          id?: number
          item?: string
          note?: string
          state?: string
        }
        Relationships: []
      }
      lead_addresses: {
        Row: {
          contact_id: string
          created_at: string
          email: string
          email_hash: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          email: string
          email_hash: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          email?: string
          email_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_addresses_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_addresses_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
        ]
      }
      manual_transfer_reconciliations: {
        Row: {
          amount_mismatch: boolean
          bank_reference: string
          confirmed_at: string
          confirmed_by: string | null
          currency: string
          expected_amount: number
          id: string
          note: string | null
          payment_id: string
          received_amount: number
          recorded_by: string | null
          sponsorship_id: string
          value_date: string
        }
        ComputedFields: never
        Insert: {
          amount_mismatch: boolean
          bank_reference: string
          confirmed_at?: string
          confirmed_by?: string | null
          currency: string
          expected_amount: number
          id?: string
          note?: string | null
          payment_id: string
          received_amount: number
          recorded_by?: string | null
          sponsorship_id: string
          value_date: string
        }
        Update: {
          amount_mismatch?: boolean
          bank_reference?: string
          confirmed_at?: string
          confirmed_by?: string | null
          currency?: string
          expected_amount?: number
          id?: string
          note?: string | null
          payment_id?: string
          received_amount?: number
          recorded_by?: string | null
          sponsorship_id?: string
          value_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_transfer_reconciliations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_transfer_reconciliations_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "manual_transfer_reconciliations_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      manual_transfer_recordings: {
        Row: {
          accept_mismatch: boolean
          bank_reference: string
          currency: string
          note: string | null
          received_amount: number
          recorded_at: string
          recorded_by: string
          sponsorship_id: string
          value_date: string
        }
        ComputedFields: never
        Insert: {
          accept_mismatch?: boolean
          bank_reference: string
          currency: string
          note?: string | null
          received_amount: number
          recorded_at?: string
          recorded_by: string
          sponsorship_id: string
          value_date: string
        }
        Update: {
          accept_mismatch?: boolean
          bank_reference?: string
          currency?: string
          note?: string | null
          received_amount?: number
          recorded_at?: string
          recorded_by?: string
          sponsorship_id?: string
          value_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_transfer_recordings_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: true
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "manual_transfer_recordings_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: true
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      mirror_batches: {
        Row: {
          deleted: number
          entity: string
          hash: string
          id: number
          payload_hash: string
          prev_hash: string
          received_at: string
          records: number
          source: string
        }
        ComputedFields: never
        Insert: {
          deleted?: number
          entity: string
          hash: string
          id?: number
          payload_hash: string
          prev_hash: string
          received_at?: string
          records: number
          source: string
        }
        Update: {
          deleted?: number
          entity?: string
          hash?: string
          id?: number
          payload_hash?: string
          prev_hash?: string
          received_at?: string
          records?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "mirror_batches_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "operating_platforms"
            referencedColumns: ["key"]
          },
        ]
      }
      mirror_groups: {
        Row: {
          country_code: string
          created_by: string | null
          deleted_at: string | null
          external_ref: string
          id: string
          institution_name: string | null
          institution_ref: string | null
          name: string
          region: string | null
          source: string | null
          source_updated_at: string | null
          supervisor_name: string | null
          supervisor_ref: string | null
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          country_code: string
          created_by?: string | null
          deleted_at?: string | null
          external_ref: string
          id?: string
          institution_name?: string | null
          institution_ref?: string | null
          name: string
          region?: string | null
          source?: string | null
          source_updated_at?: string | null
          supervisor_name?: string | null
          supervisor_ref?: string | null
          synced_at?: string
        }
        Update: {
          country_code?: string
          created_by?: string | null
          deleted_at?: string | null
          external_ref?: string
          id?: string
          institution_name?: string | null
          institution_ref?: string | null
          name?: string
          region?: string | null
          source?: string | null
          source_updated_at?: string | null
          supervisor_name?: string | null
          supervisor_ref?: string | null
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mirror_groups_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "mirror_groups_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "operating_platforms"
            referencedColumns: ["key"]
          },
        ]
      }
      mirror_sync_state: {
        Row: {
          cursor_at: string | null
          cursor_ref: string | null
          drift: Json | null
          entity: string
          last_error: string | null
          last_run_at: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          cursor_at?: string | null
          cursor_ref?: string | null
          drift?: Json | null
          entity: string
          last_error?: string | null
          last_run_at?: string | null
          source: string
        }
        Update: {
          cursor_at?: string | null
          cursor_ref?: string | null
          drift?: Json | null
          entity?: string
          last_error?: string | null
          last_run_at?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "mirror_sync_state_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "operating_platforms"
            referencedColumns: ["key"]
          },
        ]
      }
      money_issues: {
        Row: {
          amount: number | null
          created_at: string
          currency: string | null
          detail: NonNullable<Json>
          id: string
          kind: string
          orphan_id: string | null
          provider: string | null
          provider_event_id: string | null
          provider_payment_id: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          sponsorship_id: string | null
          status: string
          money_issue_events: Json | null
        }
        ComputedFields: "money_issue_events"
        Insert: {
          amount?: number | null
          created_at?: string
          currency?: string | null
          detail?: NonNullable<Json>
          id?: string
          kind: string
          orphan_id?: string | null
          provider?: string | null
          provider_event_id?: string | null
          provider_payment_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sponsorship_id?: string | null
          status?: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          currency?: string | null
          detail?: NonNullable<Json>
          id?: string
          kind?: string
          orphan_id?: string | null
          provider?: string | null
          provider_event_id?: string | null
          provider_payment_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sponsorship_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "money_issues_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_issues_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "money_issues_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "money_issues_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_prefs: {
        Row: {
          email_enabled: boolean
          muted_kinds: Database["public"]["Enums"]["notification_kind"][]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email_enabled?: boolean
          muted_kinds?: Database["public"]["Enums"]["notification_kind"][]
          updated_at?: string
          user_id: string
        }
        Update: {
          email_enabled?: boolean
          muted_kinds?: Database["public"]["Enums"]["notification_kind"][]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          campaign_id: string | null
          channel: string
          contact_id: string | null
          created_at: string
          dedupe_key: string | null
          email_attempts: number
          email_claimed_at: string | null
          email_error: string | null
          email_sent_at: string | null
          email_skip_reason: string | null
          email_state: Database["public"]["Enums"]["email_state"]
          entity: string | null
          entity_id: string | null
          guest_mail: string | null
          guest_mail_key: string | null
          id: string
          kind: Database["public"]["Enums"]["notification_kind"]
          link: string | null
          min_level: string
          purpose: string | null
          read_at: string | null
          recipient_email: string | null
          recipient_locale: string | null
          title: string
          user_id: string | null
          cc_message_line: Json | null
        }
        ComputedFields: "cc_message_line"
        Insert: {
          body?: string | null
          campaign_id?: string | null
          channel?: string
          contact_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          email_attempts?: number
          email_claimed_at?: string | null
          email_error?: string | null
          email_sent_at?: string | null
          email_skip_reason?: string | null
          email_state?: Database["public"]["Enums"]["email_state"]
          entity?: string | null
          entity_id?: string | null
          guest_mail?: string | null
          guest_mail_key?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["notification_kind"]
          link?: string | null
          min_level?: string
          purpose?: string | null
          read_at?: string | null
          recipient_email?: string | null
          recipient_locale?: string | null
          title: string
          user_id?: string | null
        }
        Update: {
          body?: string | null
          campaign_id?: string | null
          channel?: string
          contact_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          email_attempts?: number
          email_claimed_at?: string | null
          email_error?: string | null
          email_sent_at?: string | null
          email_skip_reason?: string | null
          email_state?: Database["public"]["Enums"]["email_state"]
          entity?: string | null
          entity_id?: string | null
          guest_mail?: string | null
          guest_mail_key?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["notification_kind"]
          link?: string | null
          min_level?: string
          purpose?: string | null
          read_at?: string | null
          recipient_email?: string | null
          recipient_locale?: string | null
          title?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "notifications_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "cc_purposes"
            referencedColumns: ["key"]
          },
        ]
      }
      office_members: {
        Row: {
          created_at: string
          office_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          office_id: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          office_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "office_members_office_id_fkey"
            columns: ["office_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "office_members_role_fkey"
            columns: ["role"]
            isOneToOne: false
            referencedRelation: "office_roles"
            referencedColumns: ["key"]
          },
        ]
      }
      office_reports: {
        Row: {
          attachments: string[]
          attachments_consent: boolean
          author_id: string
          body: string
          created_at: string
          id: string
          metrics: NonNullable<Json>
          office_id: string
          period_end: string | null
          period_start: string | null
          published_at: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachments?: string[]
          attachments_consent?: boolean
          author_id: string
          body?: string
          created_at?: string
          id?: string
          metrics?: NonNullable<Json>
          office_id: string
          period_end?: string | null
          period_start?: string | null
          published_at?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          attachments?: string[]
          attachments_consent?: boolean
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          metrics?: NonNullable<Json>
          office_id?: string
          period_end?: string | null
          period_start?: string | null
          published_at?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "office_reports_office_id_fkey"
            columns: ["office_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
        ]
      }
      office_roles: {
        Row: {
          can_publish: boolean
          can_write: boolean
          key: string
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          can_publish?: boolean
          can_write?: boolean
          key: string
          label: string
          sort_order?: number
        }
        Update: {
          can_publish?: boolean
          can_write?: boolean
          key?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      offices: {
        Row: {
          active: boolean
          category: string | null
          city: string | null
          country_code: string
          created_at: string
          id: string
          is_demo: boolean
          name: string
          parent_id: string | null
          region: string | null
          source_seen_at: string | null
          source_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string | null
          city?: string | null
          country_code: string
          created_at?: string
          id?: string
          is_demo?: boolean
          name: string
          parent_id?: string | null
          region?: string | null
          source_seen_at?: string | null
          source_url?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string | null
          city?: string | null
          country_code?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          name?: string
          parent_id?: string | null
          region?: string | null
          source_seen_at?: string | null
          source_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "offices_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "offices_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
        ]
      }
      operating_platforms: {
        Row: {
          active: boolean
          base_url: string | null
          country_code: string
          created_at: string
          key: string
          last_reconcile_at: string | null
          name: string
          office_reviewed: boolean
          org_id: string | null
          regions_mapped: boolean
          status: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          base_url?: string | null
          country_code: string
          created_at?: string
          key: string
          last_reconcile_at?: string | null
          name: string
          office_reviewed?: boolean
          org_id?: string | null
          regions_mapped?: boolean
          status?: string
        }
        Update: {
          active?: boolean
          base_url?: string | null
          country_code?: string
          created_at?: string
          key?: string
          last_reconcile_at?: string | null
          name?: string
          office_reviewed?: boolean
          org_id?: string | null
          regions_mapped?: boolean
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "operating_platforms_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "operating_platforms_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_job_runs: {
        Row: {
          at: string
          id: number
          job: string
          ok: boolean
        }
        ComputedFields: never
        Insert: {
          at?: string
          id?: number
          job: string
          ok: boolean
        }
        Update: {
          at?: string
          id?: number
          job?: string
          ok?: boolean
        }
        Relationships: []
      }
      ops_runs: {
        Row: {
          at: string
          checks: NonNullable<Json>
          id: number
          level: string
          notified: number
          signature: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          checks: NonNullable<Json>
          id?: number
          level: string
          notified?: number
          signature: string
        }
        Update: {
          at?: string
          checks?: NonNullable<Json>
          id?: number
          level?: string
          notified?: number
          signature?: string
        }
        Relationships: []
      }
      orphan_access_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          expires_at: string | null
          granted_scopes: string[]
          id: string
          orphan_id: string
          reason: string
          requested_package: string | null
          requester_id: string
          status: Database["public"]["Enums"]["access_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          expires_at?: string | null
          granted_scopes?: string[]
          id?: string
          orphan_id: string
          reason: string
          requested_package?: string | null
          requester_id: string
          status?: Database["public"]["Enums"]["access_status"]
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          expires_at?: string | null
          granted_scopes?: string[]
          id?: string
          orphan_id?: string
          reason?: string
          requested_package?: string | null
          requester_id?: string
          status?: Database["public"]["Enums"]["access_status"]
        }
        Relationships: [
          {
            foreignKeyName: "orphan_access_requests_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_access_requests_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "orphan_access_requests_requested_package_fkey"
            columns: ["requested_package"]
            isOneToOne: false
            referencedRelation: "access_scope_packages"
            referencedColumns: ["key"]
          },
        ]
      }
      orphan_documents: {
        Row: {
          created_at: string
          doc_type: string
          file_name: string | null
          id: string
          kind: Database["public"]["Enums"]["orphan_doc_type"]
          mime_type: string | null
          note: string | null
          orphan_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
          verified: boolean
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          doc_type: string
          file_name?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["orphan_doc_type"]
          mime_type?: string | null
          note?: string | null
          orphan_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          doc_type?: string
          file_name?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["orphan_doc_type"]
          mime_type?: string | null
          note?: string | null
          orphan_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orphan_documents_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_documents_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_field_history: {
        Row: {
          changed: boolean
          field: string
          id: number
          observed_at: string
          orphan_id: string
          received_at: string
          received_by: string | null
          role: string
          source: string
          value: NonNullable<Json>
          was: Json | null
        }
        ComputedFields: never
        Insert: {
          changed: boolean
          field: string
          id?: number
          observed_at: string
          orphan_id: string
          received_at?: string
          received_by?: string | null
          role: string
          source: string
          value: NonNullable<Json>
          was?: Json | null
        }
        Update: {
          changed?: boolean
          field?: string
          id?: number
          observed_at?: string
          orphan_id?: string
          received_at?: string
          received_by?: string | null
          role?: string
          source?: string
          value?: NonNullable<Json>
          was?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "orphan_field_history_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_field_history_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_field_observations: {
        Row: {
          field: string
          observed_at: string
          orphan_id: string
          received_at: string
          received_by: string | null
          role: string
          source: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          field: string
          observed_at: string
          orphan_id: string
          received_at?: string
          received_by?: string | null
          role: string
          source: string
          value: NonNullable<Json>
        }
        Update: {
          field?: string
          observed_at?: string
          orphan_id?: string
          received_at?: string
          received_by?: string | null
          role?: string
          source?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "orphan_field_observations_field_fkey"
            columns: ["field"]
            isOneToOne: false
            referencedRelation: "field_authority"
            referencedColumns: ["field"]
          },
          {
            foreignKeyName: "orphan_field_observations_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_field_observations_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_field_state: {
        Row: {
          applied_at: string
          applied_by: string | null
          field: string
          from_role: string
          orphan_id: string
          pinned_until_after: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          applied_by?: string | null
          field: string
          from_role: string
          orphan_id: string
          pinned_until_after?: string | null
          value: NonNullable<Json>
        }
        Update: {
          applied_at?: string
          applied_by?: string | null
          field?: string
          from_role?: string
          orphan_id?: string
          pinned_until_after?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "orphan_field_state_field_fkey"
            columns: ["field"]
            isOneToOne: false
            referencedRelation: "field_authority"
            referencedColumns: ["field"]
          },
          {
            foreignKeyName: "orphan_field_state_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_field_state_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_freezes: {
        Row: {
          frozen_at: string
          frozen_by: string | null
          orphan_id: string
          reason: string
          reason_code: string
        }
        ComputedFields: never
        Insert: {
          frozen_at?: string
          frozen_by?: string | null
          orphan_id: string
          reason: string
          reason_code?: string
        }
        Update: {
          frozen_at?: string
          frozen_by?: string | null
          orphan_id?: string
          reason?: string
          reason_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "orphan_freezes_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: true
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_freezes_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: true
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_locks: {
        Row: {
          locked_at: string
          orphan_id: string
          reason: string
          source_ref: string | null
        }
        ComputedFields: never
        Insert: {
          locked_at?: string
          orphan_id: string
          reason: string
          source_ref?: string | null
        }
        Update: {
          locked_at?: string
          orphan_id?: string
          reason?: string
          source_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orphan_locks_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: true
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_locks_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: true
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_needs: {
        Row: {
          category: Database["public"]["Enums"]["need_category"]
          created_at: string
          id: string
          monthly_amount: number
          notes: string | null
          orphan_id: string
          text_reviewed: boolean
          title: string
        }
        ComputedFields: never
        Insert: {
          category: Database["public"]["Enums"]["need_category"]
          created_at?: string
          id?: string
          monthly_amount?: number
          notes?: string | null
          orphan_id: string
          text_reviewed?: boolean
          title: string
        }
        Update: {
          category?: Database["public"]["Enums"]["need_category"]
          created_at?: string
          id?: string
          monthly_amount?: number
          notes?: string | null
          orphan_id?: string
          text_reviewed?: boolean
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "orphan_needs_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_needs_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_pending_edits: {
        Row: {
          changes: NonNullable<Json>
          created_at: string
          orphan_id: string
          previous: NonNullable<Json>
          requested_by: string | null
          updated_at: string
          via: string | null
        }
        ComputedFields: never
        Insert: {
          changes: NonNullable<Json>
          created_at?: string
          orphan_id: string
          previous: NonNullable<Json>
          requested_by?: string | null
          updated_at?: string
          via?: string | null
        }
        Update: {
          changes?: NonNullable<Json>
          created_at?: string
          orphan_id?: string
          previous?: NonNullable<Json>
          requested_by?: string | null
          updated_at?: string
          via?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orphan_pending_edits_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: true
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_pending_edits_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: true
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_private: {
        Row: {
          address: string | null
          created_at: string
          family_income: number | null
          family_size: number | null
          full_name: string | null
          guardian_name: string | null
          guardian_phone: string | null
          guardian_relation: string | null
          health_notes: string | null
          national_id: string | null
          notes: string | null
          orphan_id: string
          school_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          family_income?: number | null
          family_size?: number | null
          full_name?: string | null
          guardian_name?: string | null
          guardian_phone?: string | null
          guardian_relation?: string | null
          health_notes?: string | null
          national_id?: string | null
          notes?: string | null
          orphan_id: string
          school_name?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          family_income?: number | null
          family_size?: number | null
          full_name?: string | null
          guardian_name?: string | null
          guardian_phone?: string | null
          guardian_relation?: string | null
          health_notes?: string | null
          national_id?: string | null
          notes?: string | null
          orphan_id?: string
          school_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orphan_private_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: true
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_private_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: true
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_profile_sections: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          id: string
          note: string | null
          orphan_id: string
          section: Database["public"]["Enums"]["profile_section"]
          updated_at: string
          updated_by: string | null
          updated_role: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          note?: string | null
          orphan_id: string
          section: Database["public"]["Enums"]["profile_section"]
          updated_at?: string
          updated_by?: string | null
          updated_role?: string | null
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          note?: string | null
          orphan_id?: string
          section?: Database["public"]["Enums"]["profile_section"]
          updated_at?: string
          updated_by?: string | null
          updated_role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orphan_profile_sections_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_profile_sections_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_source_links: {
        Row: {
          external_ref: string
          linked_at: string
          linked_by: string | null
          method: string
          orphan_id: string
          role: string
          source: string
        }
        ComputedFields: never
        Insert: {
          external_ref: string
          linked_at?: string
          linked_by?: string | null
          method: string
          orphan_id: string
          role: string
          source: string
        }
        Update: {
          external_ref?: string
          linked_at?: string
          linked_by?: string | null
          method?: string
          orphan_id?: string
          role?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "orphan_source_links_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_source_links_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      orphan_trait_scores: {
        Row: {
          deleted_at: string | null
          external_ref: string
          id: string
          note: string | null
          observed_at: string
          orphan_id: string
          scale_max: number
          score: number
          source: string
          trait_id: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string | null
          external_ref: string
          id?: string
          note?: string | null
          observed_at: string
          orphan_id: string
          scale_max?: number
          score: number
          source: string
          trait_id: string
        }
        Update: {
          deleted_at?: string | null
          external_ref?: string
          id?: string
          note?: string | null
          observed_at?: string
          orphan_id?: string
          scale_max?: number
          score?: number
          source?: string
          trait_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orphan_trait_scores_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphan_trait_scores_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "orphan_trait_scores_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "operating_platforms"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "orphan_trait_scores_trait_id_fkey"
            columns: ["trait_id"]
            isOneToOne: false
            referencedRelation: "trait_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      orphans: {
        Row: {
          approved_at: string | null
          birth_date: string | null
          city: string | null
          code: string
          country: string
          country_code: string | null
          created_at: string
          created_by: string | null
          currency: string
          display_name: string
          education_stage: string | null
          exit_note: string | null
          exit_reason: string | null
          exited_at: string | null
          external_deleted_at: string | null
          external_ref: string | null
          external_source: string | null
          funded_monthly: number
          gender: string
          group_id: string | null
          guardian_id: string | null
          id: string
          monthly_need: number
          org_id: string | null
          photo_consent: Database["public"]["Enums"]["photo_consent_state"]
          photo_consent_at: string | null
          photo_consent_by: string | null
          photo_consent_doc: string | null
          photo_url: string | null
          region: string | null
          rejection_code: Database["public"]["Enums"]["rejection_code"] | null
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["orphan_status"]
          story: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          birth_date?: string | null
          city?: string | null
          code: string
          country?: string
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          display_name: string
          education_stage?: string | null
          exit_note?: string | null
          exit_reason?: string | null
          exited_at?: string | null
          external_deleted_at?: string | null
          external_ref?: string | null
          external_source?: string | null
          funded_monthly?: number
          gender?: string
          group_id?: string | null
          guardian_id?: string | null
          id?: string
          monthly_need?: number
          org_id?: string | null
          photo_consent?: Database["public"]["Enums"]["photo_consent_state"]
          photo_consent_at?: string | null
          photo_consent_by?: string | null
          photo_consent_doc?: string | null
          photo_url?: string | null
          region?: string | null
          rejection_code?: Database["public"]["Enums"]["rejection_code"] | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["orphan_status"]
          story?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          birth_date?: string | null
          city?: string | null
          code?: string
          country?: string
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          display_name?: string
          education_stage?: string | null
          exit_note?: string | null
          exit_reason?: string | null
          exited_at?: string | null
          external_deleted_at?: string | null
          external_ref?: string | null
          external_source?: string | null
          funded_monthly?: number
          gender?: string
          group_id?: string | null
          guardian_id?: string | null
          id?: string
          monthly_need?: number
          org_id?: string | null
          photo_consent?: Database["public"]["Enums"]["photo_consent_state"]
          photo_consent_at?: string | null
          photo_consent_by?: string | null
          photo_consent_doc?: string | null
          photo_url?: string | null
          region?: string | null
          rejection_code?: Database["public"]["Enums"]["rejection_code"] | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["orphan_status"]
          story?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orphans_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "orphans_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "mirror_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orphans_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_config_audit: {
        Row: {
          action: string
          actor: string | null
          at: string
          detail: NonNullable<Json>
          id: number
          set_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
          set_id?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          detail?: NonNullable<Json>
          id?: number
          set_id?: string | null
        }
        Relationships: []
      }
      payment_events: {
        Row: {
          created_at: string
          error: string | null
          event_type: string
          guest_support_id: string | null
          id: string
          payload: NonNullable<Json>
          payment_id: string | null
          processed_at: string | null
          provider: string
          provider_event_id: string
          signature_verified: boolean
          sponsorship_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          event_type: string
          guest_support_id?: string | null
          id?: string
          payload: NonNullable<Json>
          payment_id?: string | null
          processed_at?: string | null
          provider: string
          provider_event_id: string
          signature_verified?: boolean
          sponsorship_id?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          event_type?: string
          guest_support_id?: string | null
          id?: string
          payload?: NonNullable<Json>
          payment_id?: string | null
          processed_at?: string | null
          provider?: string
          provider_event_id?: string
          signature_verified?: boolean
          sponsorship_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_events_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_events_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "payment_events_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_providers: {
        Row: {
          id: string
          kind: string
          label_ar: string
          label_en: string
          secret_refs: string[]
          stopped: boolean
          test_only: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id: string
          kind: string
          label_ar: string
          label_en: string
          secret_refs?: string[]
          stopped?: boolean
          test_only?: boolean
          updated_at?: string
        }
        Update: {
          id?: string
          kind?: string
          label_ar?: string
          label_en?: string
          secret_refs?: string[]
          stopped?: boolean
          test_only?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      payment_route_sets: {
        Row: {
          approved_by: string | null
          created_at: string
          created_by: string | null
          editors: string[]
          id: string
          note: string | null
          published_at: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          editors?: string[]
          id?: string
          note?: string | null
          published_at?: string | null
          status: string
          submitted_at?: string | null
          submitted_by?: string | null
          version: number
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          editors?: string[]
          id?: string
          note?: string | null
          published_at?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          version?: number
        }
        Relationships: []
      }
      payment_routes: {
        Row: {
          currency: string
          enabled: boolean
          env: string
          id: string
          label_ar: string
          label_en: string
          max_amount: number | null
          method_code: string
          min_amount: number | null
          priority: number
          provider_id: string
          recurring: boolean
          scope: string
          set_id: string
        }
        ComputedFields: never
        Insert: {
          currency: string
          enabled?: boolean
          env: string
          id?: string
          label_ar: string
          label_en: string
          max_amount?: number | null
          method_code: string
          min_amount?: number | null
          priority: number
          provider_id: string
          recurring?: boolean
          scope: string
          set_id: string
        }
        Update: {
          currency?: string
          enabled?: boolean
          env?: string
          id?: string
          label_ar?: string
          label_en?: string
          max_amount?: number | null
          method_code?: string
          min_amount?: number | null
          priority?: number
          provider_id?: string
          recurring?: boolean
          scope?: string
          set_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_routes_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_routes_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "payment_route_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_settlements: {
        Row: {
          currency: string
          evidence: string
          fee: number
          file_hash: string | null
          gross: number
          guest_support_id: string | null
          id: string
          net: number | null
          payment_id: string | null
          payout_ref: string
          recorded_at: string
          recorded_by: string | null
          settled_on: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          currency: string
          evidence: string
          fee: number
          file_hash?: string | null
          gross: number
          guest_support_id?: string | null
          id?: string
          net?: never
          payment_id?: string | null
          payout_ref: string
          recorded_at?: string
          recorded_by?: string | null
          settled_on: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          currency?: string
          evidence?: string
          fee?: number
          file_hash?: string | null
          gross?: number
          guest_support_id?: string | null
          id?: string
          net?: never
          payment_id?: string | null
          payout_ref?: string
          recorded_at?: string
          recorded_by?: string | null
          settled_on?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_settlements_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_settlements_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_hold_audit: {
        Row: {
          action: string
          actor: string
          at: string
          hold: string
          id: number
          on_hold_after: boolean
          reason: string
          request_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          at?: string
          hold: string
          id?: number
          on_hold_after: boolean
          reason: string
          request_id?: string | null
        }
        Update: {
          action?: string
          actor?: string
          at?: string
          hold?: string
          id?: number
          on_hold_after?: boolean
          reason?: string
          request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_hold_audit_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "platform_hold_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_hold_requests: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          hold: string
          id: string
          reason: string
          requested_at: string
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          hold: string
          id?: string
          reason: string
          requested_at?: string
          requested_by: string
          status?: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          hold?: string
          id?: string
          reason?: string
          requested_at?: string
          requested_by?: string
          status?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          brand_name: string
          code_prefix: string
          currency: string
          email_hold_reason: string | null
          email_on_hold: boolean
          fee_percent: number
          fx_max_age_days: number
          id: boolean
          max_sponsorship: number
          min_sponsorship: number
          payments_hold_reason: string | null
          payments_hold_since: string | null
          payments_on_hold: boolean
          sso_disabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand_name?: string
          code_prefix?: string
          currency?: string
          email_hold_reason?: string | null
          email_on_hold?: boolean
          fee_percent?: number
          fx_max_age_days?: number
          id?: boolean
          max_sponsorship?: number
          min_sponsorship?: number
          payments_hold_reason?: string | null
          payments_hold_since?: string | null
          payments_on_hold?: boolean
          sso_disabled?: boolean
          updated_at?: string
        }
        Update: {
          brand_name?: string
          code_prefix?: string
          currency?: string
          email_hold_reason?: string | null
          email_on_hold?: boolean
          fee_percent?: number
          fx_max_age_days?: number
          id?: boolean
          max_sponsorship?: number
          min_sponsorship?: number
          payments_hold_reason?: string | null
          payments_hold_since?: string | null
          payments_on_hold?: boolean
          sso_disabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      pledge_deliveries: {
        Row: {
          created_at: string
          created_by: string
          id: string
          note: string | null
          office_id: string
          pledge_id: string
          proof_path: string | null
          stage: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          note?: string | null
          office_id: string
          pledge_id: string
          proof_path?: string | null
          stage: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          note?: string | null
          office_id?: string
          pledge_id?: string
          proof_path?: string | null
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "pledge_deliveries_office_id_fkey"
            columns: ["office_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pledge_deliveries_pledge_id_fkey"
            columns: ["pledge_id"]
            isOneToOne: false
            referencedRelation: "support_pledges"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          city: string | null
          created_at: string
          full_name: string | null
          id: string
          monthly_budget: number | null
          payer_country: string | null
          payer_country_at: string | null
          phone: string | null
          preferred_region: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          city?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          monthly_budget?: number | null
          payer_country?: string | null
          payer_country_at?: string | null
          phone?: string | null
          preferred_region?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          city?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          monthly_budget?: number | null
          payer_country?: string | null
          payer_country_at?: string | null
          phone?: string | null
          preferred_region?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      program_enrollments: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          ended_at: string | null
          id: string
          monthly_price: number
          note: string | null
          orphan_id: string
          program_id: string
          stage: Database["public"]["Enums"]["qualification_stage"]
          stage_changed_at: string
          started_at: string | null
          status: Database["public"]["Enums"]["enrollment_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          ended_at?: string | null
          id?: string
          monthly_price: number
          note?: string | null
          orphan_id: string
          program_id: string
          stage?: Database["public"]["Enums"]["qualification_stage"]
          stage_changed_at?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["enrollment_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          ended_at?: string | null
          id?: string
          monthly_price?: number
          note?: string | null
          orphan_id?: string
          program_id?: string
          stage?: Database["public"]["Enums"]["qualification_stage"]
          stage_changed_at?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["enrollment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_enrollments_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_enrollments_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "program_enrollments_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      program_units: {
        Row: {
          active: boolean
          created_at: string
          focus: string
          id: string
          material: string
          ordinal: number
          outputs: string[]
          program_id: string
          submission: string
          task: string
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          focus: string
          id?: string
          material: string
          ordinal: number
          outputs: string[]
          program_id: string
          submission: string
          task: string
          title: string
        }
        Update: {
          active?: boolean
          created_at?: string
          focus?: string
          id?: string
          material?: string
          ordinal?: number
          outputs?: string[]
          program_id?: string
          submission?: string
          task?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_units_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          category: Database["public"]["Enums"]["program_category"]
          concept_id: string | null
          created_at: string
          currency: string
          deliverables: string[]
          description: string | null
          duration_months: number | null
          id: string
          inputs: string[]
          kind: Database["public"]["Enums"]["program_kind"]
          level: Database["public"]["Enums"]["program_level"] | null
          monthly_price: number
          processes: string[]
          provider_org_id: string | null
          slug: string
          status: Database["public"]["Enums"]["program_status"]
          summary: string
          target_trait_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: Database["public"]["Enums"]["program_category"]
          concept_id?: string | null
          created_at?: string
          currency?: string
          deliverables?: string[]
          description?: string | null
          duration_months?: number | null
          id?: string
          inputs?: string[]
          kind?: Database["public"]["Enums"]["program_kind"]
          level?: Database["public"]["Enums"]["program_level"] | null
          monthly_price: number
          processes?: string[]
          provider_org_id?: string | null
          slug: string
          status?: Database["public"]["Enums"]["program_status"]
          summary: string
          target_trait_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["program_category"]
          concept_id?: string | null
          created_at?: string
          currency?: string
          deliverables?: string[]
          description?: string | null
          duration_months?: number | null
          id?: string
          inputs?: string[]
          kind?: Database["public"]["Enums"]["program_kind"]
          level?: Database["public"]["Enums"]["program_level"] | null
          monthly_price?: number
          processes?: string[]
          provider_org_id?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["program_status"]
          summary?: string
          target_trait_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "programs_concept_id_fkey"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "qualification_concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programs_provider_org_id_fkey"
            columns: ["provider_org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programs_target_trait_id_fkey"
            columns: ["target_trait_id"]
            isOneToOne: false
            referencedRelation: "qualification_traits"
            referencedColumns: ["id"]
          },
        ]
      }
      progress_reports: {
        Row: {
          attachment_url: string | null
          attachments: string[]
          created_at: string
          created_by: string | null
          education_note: string | null
          health_note: string | null
          id: string
          living_note: string | null
          org_id: string | null
          orphan_id: string
          period: string
          published_at: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["report_status"]
          summary: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachment_url?: string | null
          attachments?: string[]
          created_at?: string
          created_by?: string | null
          education_note?: string | null
          health_note?: string | null
          id?: string
          living_note?: string | null
          org_id?: string | null
          orphan_id: string
          period: string
          published_at?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          summary?: string | null
          updated_at?: string
        }
        Update: {
          attachment_url?: string | null
          attachments?: string[]
          created_at?: string
          created_by?: string | null
          education_note?: string | null
          health_note?: string | null
          id?: string
          living_note?: string | null
          org_id?: string | null
          orphan_id?: string
          period?: string
          published_at?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          summary?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "progress_reports_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "progress_reports_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "progress_reports_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      protected_admins: {
        Row: {
          created_at: string
          email: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          reason?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          reason?: string | null
        }
        Relationships: []
      }
      provider_refund_keys: {
        Row: {
          created_at: string
          guest_support_id: string | null
          kind: string
          provider: string
          refund_key: string
          sponsorship_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_support_id?: string | null
          kind: string
          provider: string
          refund_key: string
          sponsorship_id?: string | null
        }
        Update: {
          created_at?: string
          guest_support_id?: string | null
          kind?: string
          provider?: string
          refund_key?: string
          sponsorship_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_refund_keys_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_refund_keys_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "provider_refund_keys_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_concepts: {
        Row: {
          actions: string[]
          active: boolean
          created_at: string
          id: string
          intent: string
          name: string
          origin: string
          slug: string
          system_support: string[]
          trait_id: string
        }
        ComputedFields: never
        Insert: {
          actions: string[]
          active?: boolean
          created_at?: string
          id?: string
          intent: string
          name: string
          origin: string
          slug: string
          system_support: string[]
          trait_id: string
        }
        Update: {
          actions?: string[]
          active?: boolean
          created_at?: string
          id?: string
          intent?: string
          name?: string
          origin?: string
          slug?: string
          system_support?: string[]
          trait_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qualification_concepts_trait_id_fkey"
            columns: ["trait_id"]
            isOneToOne: false
            referencedRelation: "qualification_traits"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_traits: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          slug: string
          sort_order: number
          summary: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          slug: string
          sort_order?: number
          summary: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          slug?: string
          sort_order?: number
          summary?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          bucket: string
          hits: number
          identity: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          hits?: number
          identity: string
          window_start: string
        }
        Update: {
          bucket?: string
          hits?: number
          identity?: string
          window_start?: string
        }
        Relationships: []
      }
      retention_purge_config: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          enabled: boolean
          note: string
          retain_days: number
          target: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          enabled?: boolean
          note: string
          retain_days: number
          target: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          enabled?: boolean
          note?: string
          retain_days?: number
          target?: string
          updated_at?: string
        }
        Relationships: []
      }
      retention_purge_runs: {
        Row: {
          at: string
          counts: NonNullable<Json>
          deleted: number
          enabled: number
          id: number
        }
        ComputedFields: never
        Insert: {
          at?: string
          counts: NonNullable<Json>
          deleted: number
          enabled: number
          id?: number
        }
        Update: {
          at?: string
          counts?: NonNullable<Json>
          deleted?: number
          enabled?: number
          id?: number
        }
        Relationships: []
      }
      safeguarding_reports: {
        Row: {
          child_ref: string | null
          concern: string | null
          created_at: string
          id: string
          reporter_contact: string | null
          reporter_id: string | null
          reporter_name: string | null
          status: string
          ticket_id: string | null
        }
        ComputedFields: never
        Insert: {
          child_ref?: string | null
          concern?: string | null
          created_at?: string
          id?: string
          reporter_contact?: string | null
          reporter_id?: string | null
          reporter_name?: string | null
          status?: string
          ticket_id?: string | null
        }
        Update: {
          child_ref?: string | null
          concern?: string | null
          created_at?: string
          id?: string
          reporter_contact?: string | null
          reporter_id?: string | null
          reporter_name?: string | null
          status?: string
          ticket_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "safeguarding_reports_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: true
            referencedRelation: "cc_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      source_link_queue: {
        Row: {
          candidates: string[]
          country_code: string
          created_at: string
          external_ref: string
          id: string
          record: NonNullable<Json>
          resolved_at: string | null
          resolved_by: string | null
          role: string
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          candidates?: string[]
          country_code: string
          created_at?: string
          external_ref: string
          id?: string
          record: NonNullable<Json>
          resolved_at?: string | null
          resolved_by?: string | null
          role: string
          source: string
          status?: string
          updated_at?: string
        }
        Update: {
          candidates?: string[]
          country_code?: string
          created_at?: string
          external_ref?: string
          id?: string
          record?: NonNullable<Json>
          resolved_at?: string | null
          resolved_by?: string | null
          role?: string
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_link_queue_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      sponsor_exit_followups: {
        Row: {
          amount: number
          currency: string
          due_at: string
          orphan_id: string | null
          sent_at: string | null
          sponsor_id: string
          sponsorship_id: string
          suggested_orphan: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          currency: string
          due_at: string
          orphan_id?: string | null
          sent_at?: string | null
          sponsor_id: string
          sponsorship_id: string
          suggested_orphan?: string | null
        }
        Update: {
          amount?: number
          currency?: string
          due_at?: string
          orphan_id?: string | null
          sent_at?: string | null
          sponsor_id?: string
          sponsorship_id?: string
          suggested_orphan?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_exit_followups_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: true
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "sponsor_exit_followups_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: true
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsorship_amount_audit: {
        Row: {
          action: string
          actor: string | null
          amount_id: string
          at: string
          detail: NonNullable<Json>
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          amount_id: string
          at?: string
          detail?: NonNullable<Json>
          id?: number
        }
        Update: {
          action?: string
          actor?: string | null
          amount_id?: string
          at?: string
          detail?: NonNullable<Json>
          id?: number
        }
        Relationships: []
      }
      sponsorship_amounts: {
        Row: {
          approved_by: string | null
          created_at: string
          created_by: string
          currency: string
          editors: string[]
          effective_from: string
          id: string
          mode: string
          monthly_amount: number
          note: string | null
          published_at: string | null
          retired_at: string | null
          retired_by: string | null
          scope: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          created_by: string
          currency: string
          editors?: string[]
          effective_from?: string
          id?: string
          mode?: string
          monthly_amount: number
          note?: string | null
          published_at?: string | null
          retired_at?: string | null
          retired_by?: string | null
          scope: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
          version: number
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          editors?: string[]
          effective_from?: string
          id?: string
          mode?: string
          monthly_amount?: number
          note?: string | null
          published_at?: string | null
          retired_at?: string | null
          retired_by?: string | null
          scope?: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      sponsorship_billing: {
        Row: {
          customer_email_hash: string | null
          customer_id: string | null
          next_charge_on: string | null
          paid_period_start: string | null
          past_due_count: number
          past_due_month: string | null
          past_due_since: string | null
          provider: string
          provider_ending_at: string | null
          provider_status: string | null
          provider_status_at: string | null
          provider_status_since: string | null
          sponsorship_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          customer_email_hash?: string | null
          customer_id?: string | null
          next_charge_on?: string | null
          paid_period_start?: string | null
          past_due_count?: number
          past_due_month?: string | null
          past_due_since?: string | null
          provider: string
          provider_ending_at?: string | null
          provider_status?: string | null
          provider_status_at?: string | null
          provider_status_since?: string | null
          sponsorship_id: string
          updated_at?: string
        }
        Update: {
          customer_email_hash?: string | null
          customer_id?: string | null
          next_charge_on?: string | null
          paid_period_start?: string | null
          past_due_count?: number
          past_due_month?: string | null
          past_due_since?: string | null
          provider?: string
          provider_ending_at?: string | null
          provider_status?: string | null
          provider_status_at?: string | null
          provider_status_since?: string | null
          sponsorship_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsorship_billing_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: true
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "sponsorship_billing_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: true
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsorship_payments: {
        Row: {
          amount: number
          checkout_url: string | null
          created_at: string
          credited_amount: number | null
          credited_currency: string | null
          currency: string
          display_amount: number | null
          display_as_of: string | null
          display_currency: string | null
          display_rate: number | null
          failure_reason: string | null
          fee_amount: number
          fx_as_of: string | null
          fx_pair: string | null
          fx_rate: number | null
          fx_source: string | null
          id: string
          idempotency_key: string | null
          invoice_no: string | null
          net_amount: number | null
          paid_at: string | null
          payer_country: string | null
          payer_country_source: string | null
          period_end: string | null
          period_start: string | null
          provider: string | null
          provider_checkout_id: string | null
          provider_event_id: string | null
          provider_payment_id: string | null
          provider_ref: string | null
          receipt_url: string | null
          refunded_amount: number
          route_method: string | null
          route_version: number | null
          sponsor_id: string
          sponsorship_id: string
          status: Database["public"]["Enums"]["payment_status"]
          status_before_dispute:
            | Database["public"]["Enums"]["payment_status"]
            | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          checkout_url?: string | null
          created_at?: string
          credited_amount?: number | null
          credited_currency?: string | null
          currency?: string
          display_amount?: number | null
          display_as_of?: string | null
          display_currency?: string | null
          display_rate?: number | null
          failure_reason?: string | null
          fee_amount?: number
          fx_as_of?: string | null
          fx_pair?: string | null
          fx_rate?: number | null
          fx_source?: string | null
          id?: string
          idempotency_key?: string | null
          invoice_no?: string | null
          net_amount?: number | null
          paid_at?: string | null
          payer_country?: string | null
          payer_country_source?: string | null
          period_end?: string | null
          period_start?: string | null
          provider?: string | null
          provider_checkout_id?: string | null
          provider_event_id?: string | null
          provider_payment_id?: string | null
          provider_ref?: string | null
          receipt_url?: string | null
          refunded_amount?: number
          route_method?: string | null
          route_version?: number | null
          sponsor_id: string
          sponsorship_id: string
          status?: Database["public"]["Enums"]["payment_status"]
          status_before_dispute?:
            | Database["public"]["Enums"]["payment_status"]
            | null
        }
        Update: {
          amount?: number
          checkout_url?: string | null
          created_at?: string
          credited_amount?: number | null
          credited_currency?: string | null
          currency?: string
          display_amount?: number | null
          display_as_of?: string | null
          display_currency?: string | null
          display_rate?: number | null
          failure_reason?: string | null
          fee_amount?: number
          fx_as_of?: string | null
          fx_pair?: string | null
          fx_rate?: number | null
          fx_source?: string | null
          id?: string
          idempotency_key?: string | null
          invoice_no?: string | null
          net_amount?: number | null
          paid_at?: string | null
          payer_country?: string | null
          payer_country_source?: string | null
          period_end?: string | null
          period_start?: string | null
          provider?: string | null
          provider_checkout_id?: string | null
          provider_event_id?: string | null
          provider_payment_id?: string | null
          provider_ref?: string | null
          receipt_url?: string | null
          refunded_amount?: number
          route_method?: string | null
          route_version?: number | null
          sponsor_id?: string
          sponsorship_id?: string
          status?: Database["public"]["Enums"]["payment_status"]
          status_before_dispute?:
            | Database["public"]["Enums"]["payment_status"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "sponsorship_payments_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "sponsorship_payments_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsorship_refund_events: {
        Row: {
          amount: number | null
          created_at: string
          credit_note_no: string | null
          currency: string | null
          id: string
          kind: string
          note: string | null
          payment_id: string | null
          payment_ref: string | null
          provider: string
          provider_event_id: string | null
          recorded_by: string | null
          sponsor_id: string | null
          sponsorship_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          credit_note_no?: string | null
          currency?: string | null
          id?: string
          kind: string
          note?: string | null
          payment_id?: string | null
          payment_ref?: string | null
          provider: string
          provider_event_id?: string | null
          recorded_by?: string | null
          sponsor_id?: string | null
          sponsorship_id?: string | null
        }
        Update: {
          amount?: number | null
          created_at?: string
          credit_note_no?: string | null
          currency?: string | null
          id?: string
          kind?: string
          note?: string | null
          payment_id?: string | null
          payment_ref?: string | null
          provider?: string
          provider_event_id?: string | null
          recorded_by?: string | null
          sponsor_id?: string | null
          sponsorship_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sponsorship_refund_events_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsorship_refund_events_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "sponsorship_refund_events_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsorships: {
        Row: {
          amount: number
          cancel_effective_at: string | null
          cancel_note: string | null
          cancel_reason: string | null
          cancel_requested_at: string | null
          charge_amount: number | null
          charge_currency: string | null
          created_at: string
          currency: string
          end_reason: string | null
          ended_at: string | null
          enrollment_id: string | null
          exceeds_gap: boolean
          excess_at_creation: number | null
          fx_as_of: string | null
          fx_pair: string | null
          fx_rate: number | null
          fx_source: string | null
          id: string
          is_anonymous: boolean
          message: string | null
          message_reviewed_at: string | null
          message_status: string
          next_charge_at: string | null
          orphan_id: string
          paused_until: string | null
          provider: string | null
          provider_cancel_attempts: number
          provider_cancel_error: string | null
          provider_cancel_mode: string | null
          provider_cancel_state: string | null
          provider_subscription_id: string | null
          sponsor_id: string
          started_at: string | null
          status: Database["public"]["Enums"]["sponsorship_status"]
          status_changed_at: string | null
          type: Database["public"]["Enums"]["sponsorship_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancel_effective_at?: string | null
          cancel_note?: string | null
          cancel_reason?: string | null
          cancel_requested_at?: string | null
          charge_amount?: number | null
          charge_currency?: string | null
          created_at?: string
          currency?: string
          end_reason?: string | null
          ended_at?: string | null
          enrollment_id?: string | null
          exceeds_gap?: boolean
          excess_at_creation?: number | null
          fx_as_of?: string | null
          fx_pair?: string | null
          fx_rate?: number | null
          fx_source?: string | null
          id?: string
          is_anonymous?: boolean
          message?: string | null
          message_reviewed_at?: string | null
          message_status?: string
          next_charge_at?: string | null
          orphan_id: string
          paused_until?: string | null
          provider?: string | null
          provider_cancel_attempts?: number
          provider_cancel_error?: string | null
          provider_cancel_mode?: string | null
          provider_cancel_state?: string | null
          provider_subscription_id?: string | null
          sponsor_id: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["sponsorship_status"]
          status_changed_at?: string | null
          type?: Database["public"]["Enums"]["sponsorship_type"]
          updated_at?: string
        }
        Update: {
          amount?: number
          cancel_effective_at?: string | null
          cancel_note?: string | null
          cancel_reason?: string | null
          cancel_requested_at?: string | null
          charge_amount?: number | null
          charge_currency?: string | null
          created_at?: string
          currency?: string
          end_reason?: string | null
          ended_at?: string | null
          enrollment_id?: string | null
          exceeds_gap?: boolean
          excess_at_creation?: number | null
          fx_as_of?: string | null
          fx_pair?: string | null
          fx_rate?: number | null
          fx_source?: string | null
          id?: string
          is_anonymous?: boolean
          message?: string | null
          message_reviewed_at?: string | null
          message_status?: string
          next_charge_at?: string | null
          orphan_id?: string
          paused_until?: string | null
          provider?: string | null
          provider_cancel_attempts?: number
          provider_cancel_error?: string | null
          provider_cancel_mode?: string | null
          provider_cancel_state?: string | null
          provider_subscription_id?: string | null
          sponsor_id?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["sponsorship_status"]
          status_changed_at?: string | null
          type?: Database["public"]["Enums"]["sponsorship_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsorships_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "program_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsorships_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsorships_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      sso_handoff: {
        Row: {
          expires_at: string
          nonce: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          nonce: string
          token_hash: string
        }
        Update: {
          expires_at?: string
          nonce?: string
          token_hash?: string
        }
        Relationships: []
      }
      sso_identities: {
        Row: {
          email: string
          last_login_at: string
          linked_at: string
          provider: string
          subject: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email: string
          last_login_at?: string
          linked_at?: string
          provider: string
          subject: string
          user_id: string
        }
        Update: {
          email?: string
          last_login_at?: string
          linked_at?: string
          provider?: string
          subject?: string
          user_id?: string
        }
        Relationships: []
      }
      sso_replay: {
        Row: {
          expires_at: string
          jti: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          jti: string
        }
        Update: {
          expires_at?: string
          jti?: string
        }
        Relationships: []
      }
      supervisor_profiles: {
        Row: {
          active: boolean
          certified_at: string | null
          certified_by: string | null
          created_at: string
          independence_index: number
          level: Database["public"]["Enums"]["program_level"]
          note: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          certified_at?: string | null
          certified_by?: string | null
          created_at?: string
          independence_index?: number
          level?: Database["public"]["Enums"]["program_level"]
          note?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          certified_at?: string | null
          certified_by?: string | null
          created_at?: string
          independence_index?: number
          level?: Database["public"]["Enums"]["program_level"]
          note?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      support_pledges: {
        Row: {
          amount: number
          country_code: string
          created_at: string
          currency: string
          donor_entity_id: string | null
          elapsed_seconds: number | null
          fund_level: string | null
          fund_office_id: string | null
          group_id: string | null
          id: string
          kind: string
          note: string | null
          org_id: string | null
          orphan_id: string | null
          payer_country: string | null
          region: string | null
          status: string
          supporter_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          country_code: string
          created_at?: string
          currency?: string
          donor_entity_id?: string | null
          elapsed_seconds?: number | null
          fund_level?: string | null
          fund_office_id?: string | null
          group_id?: string | null
          id?: string
          kind: string
          note?: string | null
          org_id?: string | null
          orphan_id?: string | null
          payer_country?: string | null
          region?: string | null
          status?: string
          supporter_id: string
          target_type: string
        }
        Update: {
          amount?: number
          country_code?: string
          created_at?: string
          currency?: string
          donor_entity_id?: string | null
          elapsed_seconds?: number | null
          fund_level?: string | null
          fund_office_id?: string | null
          group_id?: string | null
          id?: string
          kind?: string
          note?: string | null
          org_id?: string | null
          orphan_id?: string | null
          payer_country?: string | null
          region?: string | null
          status?: string
          supporter_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_pledges_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "support_pledges_donor_entity_id_fkey"
            columns: ["donor_entity_id"]
            isOneToOne: false
            referencedRelation: "donor_entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_pledges_fund_office_id_fkey"
            columns: ["fund_office_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_pledges_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "mirror_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_pledges_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_pledges_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_pledges_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      supporter_assistant_state: {
        Row: {
          id: boolean
          message: string
          status: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          message: string
          status: number
          updated_at?: string
        }
        Update: {
          id?: boolean
          message?: string
          status?: number
          updated_at?: string
        }
        Relationships: []
      }
      timeline_events: {
        Row: {
          actor_id: string | null
          created_at: string
          detail: string | null
          event_type: string
          id: string
          orphan_id: string | null
          sponsorship_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          detail?: string | null
          event_type: string
          id?: string
          orphan_id?: string | null
          sponsorship_id?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          detail?: string | null
          event_type?: string
          id?: string
          orphan_id?: string | null
          sponsorship_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "timeline_events_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_events_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "timeline_events_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "timeline_events_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      trait_assessments: {
        Row: {
          assessed_at: string
          assessed_by: string | null
          below_threshold: boolean
          core_trait_id: string | null
          enrollment_id: string
          id: string
          note: string | null
          phase: Database["public"]["Enums"]["assessment_phase"]
          relational_trait_id: string | null
          scores: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          assessed_at?: string
          assessed_by?: string | null
          below_threshold?: boolean
          core_trait_id?: string | null
          enrollment_id: string
          id?: string
          note?: string | null
          phase: Database["public"]["Enums"]["assessment_phase"]
          relational_trait_id?: string | null
          scores: NonNullable<Json>
        }
        Update: {
          assessed_at?: string
          assessed_by?: string | null
          below_threshold?: boolean
          core_trait_id?: string | null
          enrollment_id?: string
          id?: string
          note?: string | null
          phase?: Database["public"]["Enums"]["assessment_phase"]
          relational_trait_id?: string | null
          scores?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "trait_assessments_core_trait_id_fkey"
            columns: ["core_trait_id"]
            isOneToOne: false
            referencedRelation: "qualification_traits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trait_assessments_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "program_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trait_assessments_relational_trait_id_fkey"
            columns: ["relational_trait_id"]
            isOneToOne: false
            referencedRelation: "qualification_traits"
            referencedColumns: ["id"]
          },
        ]
      }
      trait_definitions: {
        Row: {
          definition_ar: string | null
          definition_local: string | null
          deleted_at: string | null
          dimension_id: string
          elements: NonNullable<Json>
          external_ref: string
          id: string
          name_ar: string
          name_local: string | null
          sort_order: number
          source: string
          stage_label: string | null
        }
        ComputedFields: never
        Insert: {
          definition_ar?: string | null
          definition_local?: string | null
          deleted_at?: string | null
          dimension_id: string
          elements?: NonNullable<Json>
          external_ref: string
          id?: string
          name_ar: string
          name_local?: string | null
          sort_order?: number
          source: string
          stage_label?: string | null
        }
        Update: {
          definition_ar?: string | null
          definition_local?: string | null
          deleted_at?: string | null
          dimension_id?: string
          elements?: NonNullable<Json>
          external_ref?: string
          id?: string
          name_ar?: string
          name_local?: string | null
          sort_order?: number
          source?: string
          stage_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trait_definitions_dimension_id_fkey"
            columns: ["dimension_id"]
            isOneToOne: false
            referencedRelation: "trait_dimensions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trait_definitions_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "operating_platforms"
            referencedColumns: ["key"]
          },
        ]
      }
      trait_dimensions: {
        Row: {
          description: string | null
          id: string
          key: string
          label_ar: string
          label_local: string | null
          sort_order: number
          source: string
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          id?: string
          key: string
          label_ar: string
          label_local?: string | null
          sort_order?: number
          source: string
        }
        Update: {
          description?: string | null
          id?: string
          key?: string
          label_ar?: string
          label_local?: string | null
          sort_order?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "trait_dimensions_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "operating_platforms"
            referencedColumns: ["key"]
          },
        ]
      }
      trait_score_revisions: {
        Row: {
          id: number
          new_score: number
          orphan_id: string
          revised_at: string
          score_id: string
          was_observed_at: string
          was_score: number
        }
        ComputedFields: never
        Insert: {
          id?: number
          new_score: number
          orphan_id: string
          revised_at?: string
          score_id: string
          was_observed_at: string
          was_score: number
        }
        Update: {
          id?: number
          new_score?: number
          orphan_id?: string
          revised_at?: string
          score_id?: string
          was_observed_at?: string
          was_score?: number
        }
        Relationships: []
      }
      transfer_audit: {
        Row: {
          action: string
          actor: string | null
          at: string
          country_code: string | null
          detail: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: number
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          country_code?: string | null
          detail?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: never
          reason?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          country_code?: string | null
          detail?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: never
          reason?: string | null
        }
        Relationships: []
      }
      transfer_batch_lines: {
        Row: {
          batch_id: string
          currency: string
          disbursement_id: string | null
          fee: number
          guest_support_id: string | null
          id: string
          line_no: number
          month: string
          orphan_id: string
          paid: number
          payment_id: string | null
          refunded: number
          release_reason: string | null
          released_at: string | null
          resent: boolean
          sent_amount: number
          settlement_id: string
          sponsorship_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          currency: string
          disbursement_id?: string | null
          fee: number
          guest_support_id?: string | null
          id?: string
          line_no: number
          month: string
          orphan_id: string
          paid: number
          payment_id?: string | null
          refunded: number
          release_reason?: string | null
          released_at?: string | null
          resent?: boolean
          sent_amount: number
          settlement_id: string
          sponsorship_id: string
        }
        Update: {
          batch_id?: string
          currency?: string
          disbursement_id?: string | null
          fee?: number
          guest_support_id?: string | null
          id?: string
          line_no?: number
          month?: string
          orphan_id?: string
          paid?: number
          payment_id?: string | null
          refunded?: number
          release_reason?: string | null
          released_at?: string | null
          resent?: boolean
          sent_amount?: number
          settlement_id?: string
          sponsorship_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_batch_lines_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "transfer_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_batch_lines_disbursement_fkey"
            columns: ["disbursement_id"]
            isOneToOne: false
            referencedRelation: "disbursements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_batch_lines_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_batch_lines_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_batch_lines_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "transfer_batch_lines_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_batch_lines_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "payment_settlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_batch_lines_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "transfer_batch_lines_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_batches: {
        Row: {
          authorised_at: string | null
          authorised_by: string | null
          bank_amount: number | null
          bank_ref: string | null
          batch_no: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          closed_at: string | null
          country_code: string
          created_at: string
          currency: string
          editors: string[]
          fee_total: number | null
          id: string
          lines_hash: string | null
          month: string
          org_id: string
          prepared_by: string
          received_amount: number | null
          received_at: string | null
          received_by: string | null
          received_currency: string | null
          received_fx: number | null
          received_fx_id: string | null
          received_fx_on: string | null
          received_ok_at: string | null
          received_ok_by: string | null
          received_ok_reason: string | null
          received_on: string | null
          recorded_at: string | null
          setting_id: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          total: number | null
          transferred_on: string | null
        }
        ComputedFields: never
        Insert: {
          authorised_at?: string | null
          authorised_by?: string | null
          bank_amount?: number | null
          bank_ref?: string | null
          batch_no?: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          closed_at?: string | null
          country_code: string
          created_at?: string
          currency: string
          editors: string[]
          fee_total?: number | null
          id?: string
          lines_hash?: string | null
          month: string
          org_id: string
          prepared_by: string
          received_amount?: number | null
          received_at?: string | null
          received_by?: string | null
          received_currency?: string | null
          received_fx?: number | null
          received_fx_id?: string | null
          received_fx_on?: string | null
          received_ok_at?: string | null
          received_ok_by?: string | null
          received_ok_reason?: string | null
          received_on?: string | null
          recorded_at?: string | null
          setting_id: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          total?: number | null
          transferred_on?: string | null
        }
        Update: {
          authorised_at?: string | null
          authorised_by?: string | null
          bank_amount?: number | null
          bank_ref?: string | null
          batch_no?: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          closed_at?: string | null
          country_code?: string
          created_at?: string
          currency?: string
          editors?: string[]
          fee_total?: number | null
          id?: string
          lines_hash?: string | null
          month?: string
          org_id?: string
          prepared_by?: string
          received_amount?: number | null
          received_at?: string | null
          received_by?: string | null
          received_currency?: string | null
          received_fx?: number | null
          received_fx_id?: string | null
          received_fx_on?: string | null
          received_ok_at?: string | null
          received_ok_by?: string | null
          received_ok_reason?: string | null
          received_on?: string | null
          recorded_at?: string | null
          setting_id?: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          total?: number | null
          transferred_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfer_batches_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "transfer_batches_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_batches_received_fx_id_fkey"
            columns: ["received_fx_id"]
            isOneToOne: false
            referencedRelation: "fx_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_batches_setting_id_fkey"
            columns: ["setting_id"]
            isOneToOne: false
            referencedRelation: "transfer_settings"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_carried: {
        Row: {
          decide_reason: string | null
          decided_at: string | null
          decided_by: string | null
          from_org: string | null
          moved_at: string
          orphan_id: string
          outside: boolean | null
          source_id: string
        }
        ComputedFields: never
        Insert: {
          decide_reason?: string | null
          decided_at?: string | null
          decided_by?: string | null
          from_org?: string | null
          moved_at?: string
          orphan_id: string
          outside?: boolean | null
          source_id: string
        }
        Update: {
          decide_reason?: string | null
          decided_at?: string | null
          decided_by?: string | null
          from_org?: string | null
          moved_at?: string
          orphan_id?: string
          outside?: boolean | null
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_carried_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_carried_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      transfer_charge_stops: {
        Row: {
          asked_at: string | null
          attempts: number
          created_at: string
          error: string | null
          id: string
          provider: string
          provider_subscription_id: string
          released_at: string | null
          resume_asked_at: string | null
          sponsorship_id: string
          state: string
          stopped_at: string | null
          unanswered: string | null
          updated_at: string
          wrong_from: string | null
        }
        ComputedFields: never
        Insert: {
          asked_at?: string | null
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          provider: string
          provider_subscription_id: string
          released_at?: string | null
          resume_asked_at?: string | null
          sponsorship_id: string
          state?: string
          stopped_at?: string | null
          unanswered?: string | null
          updated_at?: string
          wrong_from?: string | null
        }
        Update: {
          asked_at?: string | null
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          provider?: string
          provider_subscription_id?: string
          released_at?: string | null
          resume_asked_at?: string | null
          sponsorship_id?: string
          state?: string
          stopped_at?: string | null
          unanswered?: string | null
          updated_at?: string
          wrong_from?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfer_charge_stops_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "transfer_charge_stops_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_exclusions: {
        Row: {
          created_at: string
          created_by: string | null
          guest_support_id: string | null
          id: string
          lift_reason: string | null
          lifted_at: string | null
          lifted_by: string | null
          mistake: boolean
          note: string | null
          notes_cleared_at: string | null
          org_id: string | null
          orphan_id: string | null
          payment_id: string | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          guest_support_id?: string | null
          id?: string
          lift_reason?: string | null
          lifted_at?: string | null
          lifted_by?: string | null
          mistake?: boolean
          note?: string | null
          notes_cleared_at?: string | null
          org_id?: string | null
          orphan_id?: string | null
          payment_id?: string | null
          reason: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          guest_support_id?: string | null
          id?: string
          lift_reason?: string | null
          lifted_at?: string | null
          lifted_by?: string | null
          mistake?: boolean
          note?: string | null
          notes_cleared_at?: string | null
          org_id?: string | null
          orphan_id?: string | null
          payment_id?: string | null
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_exclusions_guest_support_id_fkey"
            columns: ["guest_support_id"]
            isOneToOne: false
            referencedRelation: "guest_supports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_exclusions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_exclusions_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_exclusions_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
          {
            foreignKeyName: "transfer_exclusions_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_returns: {
        Row: {
          amount: number
          bank_ref: string | null
          batch_id: string
          before_receipt: boolean
          currency: string
          decide_reason: string | null
          decided_at: string | null
          decided_by: string | null
          disbursement_id: string | null
          id: string
          kind: string
          proposed_at: string
          proposed_by: string
          reason: string
          returned_on: string
          state: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          bank_ref?: string | null
          batch_id: string
          before_receipt?: boolean
          currency: string
          decide_reason?: string | null
          decided_at?: string | null
          decided_by?: string | null
          disbursement_id?: string | null
          id?: string
          kind?: string
          proposed_at?: string
          proposed_by: string
          reason: string
          returned_on: string
          state?: string
        }
        Update: {
          amount?: number
          bank_ref?: string | null
          batch_id?: string
          before_receipt?: boolean
          currency?: string
          decide_reason?: string | null
          decided_at?: string | null
          decided_by?: string | null
          disbursement_id?: string | null
          id?: string
          kind?: string
          proposed_at?: string
          proposed_by?: string
          reason?: string
          returned_on?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_returns_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "transfer_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_returns_disbursement_id_fkey"
            columns: ["disbursement_id"]
            isOneToOne: false
            referencedRelation: "disbursements"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_settings: {
        Row: {
          approvers: string[]
          bank_account_ref: string
          confirmers: string[]
          country_code: string
          decide_reason: string | null
          decided_at: string | null
          decided_by: string | null
          fee_policy: string
          id: string
          org_id: string
          preparers: string[]
          proposed_at: string
          proposed_by: string
          reason: string
          start_month: string
          status: string
          unbatched_days: number
        }
        ComputedFields: never
        Insert: {
          approvers: string[]
          bank_account_ref: string
          confirmers: string[]
          country_code: string
          decide_reason?: string | null
          decided_at?: string | null
          decided_by?: string | null
          fee_policy: string
          id?: string
          org_id: string
          preparers: string[]
          proposed_at?: string
          proposed_by: string
          reason: string
          start_month: string
          status?: string
          unbatched_days: number
        }
        Update: {
          approvers?: string[]
          bank_account_ref?: string
          confirmers?: string[]
          country_code?: string
          decide_reason?: string | null
          decided_at?: string | null
          decided_by?: string | null
          fee_policy?: string
          id?: string
          org_id?: string
          preparers?: string[]
          proposed_at?: string
          proposed_by?: string
          reason?: string
          start_month?: string
          status?: string
          unbatched_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "transfer_settings_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "transfer_settings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_slips: {
        Row: {
          deleted_at: string | null
          disbursement_id: string
          etag: string | null
          issued_at: string
          issued_to: string
          object_id: string | null
          path: string
          refused_at: string | null
          used_amount: number | null
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string | null
          disbursement_id: string
          etag?: string | null
          issued_at?: string
          issued_to: string
          object_id?: string | null
          path: string
          refused_at?: string | null
          used_amount?: number | null
          used_at?: string | null
        }
        Update: {
          deleted_at?: string | null
          disbursement_id?: string
          etag?: string | null
          issued_at?: string
          issued_to?: string
          object_id?: string | null
          path?: string
          refused_at?: string | null
          used_amount?: number | null
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfer_slips_disbursement_id_fkey"
            columns: ["disbursement_id"]
            isOneToOne: false
            referencedRelation: "disbursements"
            referencedColumns: ["id"]
          },
        ]
      }
      trust_snapshots: {
        Row: {
          alerts_critical_open: number
          conflicts_open: number
          country_code: string
          files: number
          flagged: number
          taken_at: string
          verified: number
          week_start: string
        }
        ComputedFields: never
        Insert: {
          alerts_critical_open: number
          conflicts_open: number
          country_code: string
          files: number
          flagged: number
          taken_at?: string
          verified: number
          week_start: string
        }
        Update: {
          alerts_critical_open?: number
          conflicts_open?: number
          country_code?: string
          files?: number
          flagged?: number
          taken_at?: string
          verified?: number
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "trust_snapshots_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      ui_locale_reviewers: {
        Row: {
          added_at: string
          added_by: string | null
          locale: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          locale: string
          user_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          locale?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ui_locale_reviewers_locale_fkey"
            columns: ["locale"]
            isOneToOne: false
            referencedRelation: "ui_locales"
            referencedColumns: ["code"]
          },
        ]
      }
      ui_locales: {
        Row: {
          code: string
          countries: string[]
          dir: string
          enabled_at: string
          enabled_by: string | null
          live_at: string | null
          name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          code: string
          countries?: string[]
          dir?: string
          enabled_at?: string
          enabled_by?: string | null
          live_at?: string | null
          name: string
          status?: string
        }
        Update: {
          code?: string
          countries?: string[]
          dir?: string
          enabled_at?: string
          enabled_by?: string | null
          live_at?: string | null
          name?: string
          status?: string
        }
        Relationships: []
      }
      ui_translation_revisions: {
        Row: {
          action: string
          actor: string | null
          at: string
          id: number
          key: string
          locale: string
          origin: string | null
          status: string
          text: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          id?: number
          key: string
          locale: string
          origin?: string | null
          status: string
          text?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          id?: number
          key?: string
          locale?: string
          origin?: string | null
          status?: string
          text?: string | null
        }
        Relationships: []
      }
      ui_translations: {
        Row: {
          key: string
          locale: string
          origin: string
          published_at: string | null
          published_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source_hash: string
          status: string
          text: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          key: string
          locale: string
          origin?: string
          published_at?: string | null
          published_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_hash: string
          status?: string
          text: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          key?: string
          locale?: string
          origin?: string
          published_at?: string | null
          published_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_hash?: string
          status?: string
          text?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ui_translations_locale_fkey"
            columns: ["locale"]
            isOneToOne: false
            referencedRelation: "ui_locales"
            referencedColumns: ["code"]
          },
        ]
      }
      unlock_requests: {
        Row: {
          applied_at: string | null
          approvals: string[]
          approved_at: string | null
          created_at: string
          decided_by: string | null
          decision_note: string | null
          discrepancy_id: string | null
          document: string | null
          expires_at: string | null
          id: string
          op: string
          orphan_id: string
          patch: NonNullable<Json>
          reason: string
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          approvals?: string[]
          approved_at?: string | null
          created_at?: string
          decided_by?: string | null
          decision_note?: string | null
          discrepancy_id?: string | null
          document?: string | null
          expires_at?: string | null
          id?: string
          op: string
          orphan_id: string
          patch?: NonNullable<Json>
          reason: string
          requested_by: string
          status?: string
        }
        Update: {
          applied_at?: string | null
          approvals?: string[]
          approved_at?: string | null
          created_at?: string
          decided_by?: string | null
          decision_note?: string | null
          discrepancy_id?: string | null
          document?: string | null
          expires_at?: string | null
          id?: string
          op?: string
          orphan_id?: string
          patch?: NonNullable<Json>
          reason?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "unlock_requests_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "orphans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unlock_requests_orphan_id_fkey"
            columns: ["orphan_id"]
            isOneToOne: false
            referencedRelation: "paid_sums"
            referencedColumns: ["orphan_id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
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
      cc_consent_current: {
        Row: {
          action: string | null
          at: string | null
          basis: string | null
          channel: string | null
          contact_id: string | null
          purpose: string | null
          source: string | null
          text_version: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "cc_consent_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_consent_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "cc_segment_facts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "cc_consent_events_purpose_fkey"
            columns: ["purpose"]
            isOneToOne: false
            referencedRelation: "cc_purposes"
            referencedColumns: ["key"]
          },
        ]
      }
      cc_segment_facts: {
        Row: {
          active_sponsorships: number | null
          claimed: boolean | null
          contact_id: string | null
          country: string | null
          days_since_gift: number | null
          has_refund: boolean | null
          kind: string | null
          lifecycle: string | null
          locale: string | null
          payer_country: string | null
        }
        ComputedFields: never
        Insert: {
          active_sponsorships?: never
          claimed?: never
          contact_id?: string | null
          country?: string | null
          days_since_gift?: never
          has_refund?: never
          kind?: string | null
          lifecycle?: string | null
          locale?: string | null
          payer_country?: string | null
        }
        Update: {
          active_sponsorships?: never
          claimed?: never
          contact_id?: string | null
          country?: string | null
          days_since_gift?: never
          has_refund?: never
          kind?: string | null
          lifecycle?: string | null
          locale?: string | null
          payer_country?: string | null
        }
        Relationships: []
      }
      paid_sums: {
        Row: {
          country_code: string | null
          currency: string | null
          exited_at: string | null
          kind: string | null
          month: string | null
          org_id: string | null
          orphan_id: string | null
          paid: number | null
          paid_on: string | null
          refunded: number | null
          source_id: string | null
          sponsor_id: string | null
          sponsorship_id: string | null
          state: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orphans_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "orphans_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "care_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      refund_asked_again: {
        Row: {
          sponsorship_id: string | null
        }
        ComputedFields: never
        Insert: {
          sponsorship_id?: string | null
        }
        Update: {
          sponsorship_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "money_issues_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "money_issues_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      refund_decided: {
        Row: {
          sponsorship_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "money_issues_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorship_over"
            referencedColumns: ["sponsorship_id"]
          },
          {
            foreignKeyName: "money_issues_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsorship_holds: {
        Row: {
          at: string | null
          sponsorship_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      sponsorship_over: {
        Row: {
          at: string | null
          cause: string | null
          sponsorship_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      _enrollment_supervisor_any: {
        Args: { _enrollment: string }
        Returns: string
      }
      _ops_checks: { Args: Record<PropertyKey, never>; Returns: Json }
      _ops_level: { Args: { _checks: Json }; Returns: string }
      _orphan_traits_data: { Args: { _orphan: string }; Returns: Json }
      access_scope_catalog: { Args: Record<PropertyKey, never>; Returns: Json }
      access_thread: { Args: { _request: string }; Returns: Json }
      access_viewer_name: { Args: { _viewer: string }; Returns: string }
      account_refund_notice: {
        Args: {
          _g: Omit<
            Database["public"]["Tables"]["guest_supports"]["Row"],
            Database["public"]["Tables"]["guest_supports"]["ComputedFields"]
          >
          _was: number
        }
        Returns: boolean
      }
      admin_access_requests: { Args: { _status?: string }; Returns: Json }
      admin_add_person: {
        Args: { _confirm_duplicates?: boolean; _dry_run?: boolean; _row: Json }
        Returns: Json
      }
      admin_alert_resolve: {
        Args: { _id: string; _note?: string; _status: string }
        Returns: Json
      }
      admin_alerts: {
        Args: { _after?: Json; _country?: string; _limit?: number }
        Returns: Json
      }
      admin_api_clients: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_apply_unlock: { Args: { _request: string }; Returns: Json }
      admin_approve_unlock: { Args: { _request: string }; Returns: Json }
      admin_approved_orgs: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_archive_child: {
        Args: { _note?: string; _orphan: string; _reason: string }
        Returns: Json
      }
      admin_assign_office_member: {
        Args: { _email: string; _office: string; _role: string }
        Returns: undefined
      }
      admin_audit_log: {
        Args: {
          _action?: string
          _actor?: string
          _before_at?: string
          _before_id?: string
          _country?: string
          _entity?: string
          _limit?: number
          _since?: string
          _until?: string
        }
        Returns: Json
      }
      admin_bank_refund_context: { Args: { _issue: string }; Returns: Json }
      admin_bank_refund_decide: {
        Args: {
          _confirm: boolean
          _issue: string
          _note: string
          _refund: string
        }
        Returns: Json
      }
      admin_bank_refund_record: {
        Args: {
          _amount: number
          _issue: string
          _note: string
          _reference: string
          _returned_on: string
        }
        Returns: Json
      }
      admin_care_org_context: { Args: { _id: string }; Returns: Json }
      admin_charge_hold_context: { Args: { _issue: string }; Returns: Json }
      admin_charge_hold_decide: {
        Args: {
          _decision: string
          _issue: string
          _note: string
          _view: string
        }
        Returns: Json
      }
      admin_child_overview: { Args: { _orphan: string }; Returns: Json }
      admin_child_profile_decide: {
        Args: {
          _approve: boolean
          _expires?: string
          _note: string
          _request: string
          _tags?: string[]
        }
        Returns: Json
      }
      admin_child_profile_grant: {
        Args: {
          _expires: string
          _orphan: string
          _reason: string
          _section: string
          _tags?: string[]
          _viewer_email: string
        }
        Returns: Json
      }
      admin_child_profile_photo_settle: {
        Args: { _approve: boolean; _proposal: string; _reason: string }
        Returns: Json
      }
      admin_child_profile_proposals: {
        Args: { _orphan?: string }
        Returns: Json
      }
      admin_child_profile_renew: {
        Args: { _grant: string; _reason: string; _until: string }
        Returns: Json
      }
      admin_child_profile_revoke: {
        Args: { _grant: string; _reason: string }
        Returns: Json
      }
      admin_child_profile_section_set: {
        Args: { _level: string; _reason: string; _section: string }
        Returns: Json
      }
      admin_child_profile_state: {
        Args: {
          _include_inactive?: boolean
          _orphan?: string
          _status?: string
          _tag?: string
          _viewer_tag?: string
        }
        Returns: Json
      }
      admin_children_search: {
        Args: {
          _country?: string
          _level?: string
          _limit?: number
          _offset?: number
          _q?: string
          _status?: string
        }
        Returns: Json
      }
      admin_circle_role_context: { Args: { _id: string }; Returns: Json }
      admin_conflict_reject: {
        Args: { _id: string; _reason: string }
        Returns: Json
      }
      admin_conflict_resolve: {
        Args: { _choice: string; _id: string; _value?: Json }
        Returns: Json
      }
      admin_conflicts: {
        Args: { _after?: Json; _country?: string; _limit?: number }
        Returns: Json
      }
      admin_conflicts_resolve_bulk: {
        Args: { _choice: string; _ids: string[] }
        Returns: Json
      }
      admin_country_source_preview: {
        Args: { _country: string; _mode: string }
        Returns: Json
      }
      admin_country_source_set: {
        Args: {
          _country: string
          _mode: string
          _source: string
          _stale_days?: number
        }
        Returns: Json
      }
      admin_data_health: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_data_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_decision_context: {
        Args: { _id: string; _kind: string }
        Returns: Json
      }
      admin_decision_inbox: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_decision_log: {
        Args: {
          _before_at?: string
          _before_id?: string
          _kind?: string
          _limit?: number
          _orphan?: string
        }
        Returns: Json
      }
      admin_doubled_first_charges: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_email_auth_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_email_auth_set: {
        Args: {
          _domain: string
          _note: string
          _record: string
          _state: string
        }
        Returns: number
      }
      admin_enable_locale: {
        Args: { _code: string; _country: string; _dir: string; _name: string }
        Returns: undefined
      }
      admin_export: { Args: { _dataset: string }; Returns: Json }
      admin_find_persons: {
        Args: { _country?: string; _limit?: number; _q?: string }
        Returns: Json
      }
      admin_fund_allocation_approve: {
        Args: { _id: string; _reason: string }
        Returns: Json
      }
      admin_fund_allocation_import: {
        Args: { _country: string; _dry?: boolean; _rows: Json }
        Returns: Json
      }
      admin_fund_allocation_record: {
        Args: {
          _amount: number
          _country: string
          _currency: string
          _description: string
          _evidence_ref?: string
          _method: string
          _office: string
          _orphan: string
          _place_label: string
          _region: string
          _source_id: string
          _source_kind: string
          _spent_on: string
        }
        Returns: Json
      }
      admin_fund_allocation_report_export: {
        Args: { _country?: string }
        Returns: Json
      }
      admin_fund_allocation_void: {
        Args: { _id: string; _reason: string }
        Returns: Json
      }
      admin_fund_allocations_list: { Args: { _status?: string }; Returns: Json }
      admin_fund_sources: { Args: { _country: string }; Returns: Json }
      admin_fx_firm: {
        Args: { _from: string; _to: string }
        Returns: {
          as_of: string
          inverse: boolean
          rate: number
          source: string
        }[]
      }
      admin_fx_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_golden_import: {
        Args: {
          _country: string
          _records: Json
          _role: string
          _source: string
        }
        Returns: Json
      }
      admin_grant_payload: { Args: { _request: string }; Returns: Json }
      admin_group_members: { Args: { _group: string }; Returns: Json }
      admin_groups: { Args: { _country?: string }; Returns: Json }
      admin_guest_claim_transfer_log: {
        Args: { _before_at?: string; _before_id?: string; _limit?: number }
        Returns: {
          account_hint: string
          amount: number
          created_at: string
          currency: string
          id: string
          kind: string
          payer_hint: string
          receipt_no: string
        }[]
      }
      admin_guest_claim_transfers: {
        Args: { _limit?: number }
        Returns: {
          account_hint: string
          created_at: string
          guest_support_id: string
          id: string
          payer_hint: string
          receipt_no: string
        }[]
      }
      admin_guest_receipt_search: { Args: { _q: string }; Returns: Json }
      admin_guest_review_history: {
        Args: { _before?: string; _limit?: number }
        Returns: Json
      }
      admin_guest_review_queue: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_guest_review_resolve: {
        Args: { _action: string; _guest: string; _note: string }
        Returns: Json
      }
      admin_guest_row: {
        Args: {
          _g: Omit<
            Database["public"]["Tables"]["guest_supports"]["Row"],
            Database["public"]["Tables"]["guest_supports"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      admin_guest_unclaimed: { Args: { _limit?: number }; Returns: Json }
      admin_hold_approve_lift: {
        Args: { _reason: string; _request: string }
        Returns: Json
      }
      admin_hold_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_hold_reapply: {
        Args: { _hold: string; _reason: string }
        Returns: Json
      }
      admin_hold_request_lift: {
        Args: { _hold: string; _reason: string }
        Returns: Json
      }
      admin_hold_withdraw: {
        Args: { _reason: string; _request: string }
        Returns: Json
      }
      admin_import_persons: {
        Args: { _dry_run?: boolean; _rows: Json }
        Returns: Json
      }
      admin_intake_country_exception_set: {
        Args: { _country: string; _on: boolean; _org: string; _reason: string }
        Returns: Json
      }
      admin_integrity_queue: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_launch_attest: {
        Args: {
          _drill_on?: string
          _item: string
          _note: string
          _state: string
        }
        Returns: number
      }
      admin_launch_attest_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_link_create_unmatched: { Args: { _country: string }; Returns: Json }
      admin_link_queue: {
        Args: { _after?: Json; _country?: string; _limit?: number }
        Returns: Json
      }
      admin_link_resolve: {
        Args: { _action: string; _id: string; _orphan?: string }
        Returns: Json
      }
      admin_list: {
        Args: { _limit?: number; _list: string; _offset?: number; _q?: string }
        Returns: Json
      }
      admin_locale_reviewers: { Args: { _code: string }; Returns: Json }
      admin_mirror_status: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_money_issue_dispute_won: {
        Args: { _issue: string; _note: string }
        Returns: Json
      }
      admin_notifications_queue: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_office_reports: {
        Args: { _limit?: number; _status?: string }
        Returns: Json
      }
      admin_offices_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_ops_job_ages: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_orphan_freeze: {
        Args: { _code?: string; _orphan: string; _reason: string }
        Returns: Json
      }
      admin_orphan_lock: { Args: { _orphan: string }; Returns: Json }
      admin_orphan_unfreeze: { Args: { _orphan: string }; Returns: Json }
      admin_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_payment_draft_discard: {
        Args: { _set: string }
        Returns: undefined
      }
      admin_payment_draft_open: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      admin_payment_draft_return: {
        Args: { _note: string; _set: string }
        Returns: undefined
      }
      admin_payment_draft_submit: { Args: { _set: string }; Returns: undefined }
      admin_payment_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_payment_provider_stop: {
        Args: { _note: string; _provider: string; _stopped: boolean }
        Returns: undefined
      }
      admin_payment_publish: {
        Args: { _note: string; _set: string }
        Returns: number
      }
      admin_payment_routes_copy: {
        Args: { _from: string; _set: string; _to: string[] }
        Returns: number
      }
      admin_payment_routes_save: {
        Args: { _routes: Json; _scope: string; _set: string }
        Returns: undefined
      }
      admin_queue_counts: { Args: { _country?: string }; Returns: Json }
      admin_records: {
        Args: {
          _kind: string
          _limit?: number
          _offset?: number
          _q?: string
          _status?: string
        }
        Returns: Json
      }
      admin_refund_ask_again: {
        Args: { _exclusion: string; _reason: string }
        Returns: Json
      }
      admin_regions: { Args: { _country: string }; Returns: Json }
      admin_reject_unlock: {
        Args: { _note: string; _request: string }
        Returns: undefined
      }
      admin_remove_group_member: { Args: { _orphan: string }; Returns: Json }
      admin_request_unlock: {
        Args: {
          _document?: string
          _op: string
          _orphan: string
          _patch: Json
          _reason: string
        }
        Returns: string
      }
      admin_resolve_discrepancy: {
        Args: { _accept: boolean; _id: string; _reason: string }
        Returns: string
      }
      admin_resolve_money_issue: {
        Args: { _issue: string; _note: string }
        Returns: undefined
      }
      admin_retention_schedule: {
        Args: Record<PropertyKey, never>
        Returns: {
          basis: string
          days: number
          key: string
          note: string
          source: string
        }[]
      }
      admin_review_office_report: {
        Args: { _publish: boolean; _report: string }
        Returns: undefined
      }
      admin_safeguarding_candidates: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_safeguarding_officer_decide: {
        Args: { _approve: boolean; _reason: string; _request: string }
        Returns: string
      }
      admin_safeguarding_officer_ready: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_safeguarding_officer_set: {
        Args: { _grant: boolean; _reason: string; _user: string }
        Returns: string
      }
      admin_safeguarding_officers: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_save_group: {
        Args: {
          _country: string
          _id: string
          _institution?: string
          _name: string
          _region?: string
          _supervisor?: string
        }
        Returns: Json
      }
      admin_save_region: {
        Args: {
          _active?: boolean
          _cascade?: boolean
          _country: string
          _geo_id?: string
          _id: string
          _name_ar: string
          _name_local?: string
          _sort?: number
        }
        Returns: Json
      }
      admin_schema_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      admin_search: { Args: { _limit?: number; _q: string }; Returns: Json }
      admin_security_switches: { Args: { _orphan?: string }; Returns: Json }
      admin_seed_regions: {
        Args: { _country: string; _rows: Json }
        Returns: Json
      }
      admin_set_country_emergency: {
        Args: { _code: string; _note: string; _on: boolean }
        Returns: undefined
      }
      admin_set_fx_max_age: { Args: { _days: number }; Returns: number }
      admin_set_fx_rate: {
        Args: {
          _as_of: string
          _base: string
          _indicative?: boolean
          _quote: string
          _rate: number
          _source: string
        }
        Returns: string
      }
      admin_set_group_member: {
        Args: {
          _adopt_country?: boolean
          _group: string
          _move?: boolean
          _orphan: string
          _region_choice?: string
        }
        Returns: Json
      }
      admin_set_locale_reviewer: {
        Args: { _add: boolean; _code: string; _email: string }
        Returns: undefined
      }
      admin_set_locale_status: {
        Args: { _code: string; _status: string }
        Returns: undefined
      }
      admin_set_platform_org: {
        Args: { _org: string; _platform: string }
        Returns: undefined
      }
      admin_set_pledge_status: {
        Args: { _pledge: string; _reason?: string; _status: string }
        Returns: undefined
      }
      admin_set_source: {
        Args: {
          _key: string
          _office_reviewed?: boolean
          _regions_mapped?: boolean
          _status: string
        }
        Returns: Json
      }
      admin_sources_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_sponsorship_amount_draft: {
        Args: {
          _amount: number
          _currency: string
          _effective_from: string
          _mode: string
          _note: string
          _scope: string
        }
        Returns: string
      }
      admin_sponsorship_amount_edit: {
        Args: {
          _amount: number
          _effective_from: string
          _id: string
          _mode: string
          _note: string
        }
        Returns: undefined
      }
      admin_sponsorship_amount_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_sponsorship_amount_publish: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      admin_sponsorship_amount_retire: {
        Args: { _id: string; _reason: string }
        Returns: number
      }
      admin_sponsorship_amount_submit: {
        Args: { _id: string }
        Returns: undefined
      }
      admin_sponsorship_dispute_won: {
        Args: { _note: string; _payment: string }
        Returns: Json
      }
      admin_sso_set_disabled: { Args: { _disabled: boolean }; Returns: Json }
      admin_staff_mfa_grace_set: {
        Args: { _country: string; _until: string; _user: string }
        Returns: Json
      }
      admin_staff_mfa_readiness: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_supervisors: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_support_summary: { Args: { _months?: number }; Returns: Json }
      admin_today_strip: { Args: { _country: string }; Returns: Json }
      admin_transfer_context: { Args: { _id: string }; Returns: Json }
      admin_transfer_exclusion_lift: {
        Args: { _exclusion: string; _reason: string }
        Returns: Json
      }
      admin_transfer_exclusion_set: {
        Args: { _id: string; _note: string; _reason: string; _scope: string }
        Returns: Json
      }
      admin_transfer_exclusions: { Args: { _country: string }; Returns: Json }
      admin_transfer_export: {
        Args: { _country: string; _from: string; _to: string }
        Returns: Json
      }
      admin_transfer_holds_screen: { Args: { _country: string }; Returns: Json }
      admin_transfer_moved_decide: {
        Args: {
          _orphan: string
          _reason: string
          _send: boolean
          _sources: string[]
        }
        Returns: Json
      }
      admin_transfer_readiness: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_transfer_setting_decide: {
        Args: {
          _activate: boolean
          _people_known?: boolean
          _reason: string
          _setting: string
        }
        Returns: Json
      }
      admin_transfer_setting_propose: {
        Args: {
          _approvers: string[]
          _bank_account_ref: string
          _confirmers: string[]
          _country: string
          _fee_policy: string
          _org: string
          _preparers: string[]
          _reason: string
          _start_month: string
          _unbatched_days: number
        }
        Returns: Json
      }
      admin_transfer_settings: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_transfer_settings_screen: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_transfer_settlement_void: {
        Args: { _reason: string; _settlement: string }
        Returns: Json
      }
      admin_transfer_settlements: { Args: { _refs: string[] }; Returns: Json }
      admin_trust_aging: { Args: { _limit?: number }; Returns: Json }
      admin_trust_decisions: {
        Args: {
          _action?: string
          _before_at?: string
          _before_id?: string
          _country?: string
          _limit?: number
        }
        Returns: Json
      }
      admin_trust_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_trust_team: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_trust_weekly: { Args: { _country: string }; Returns: Json }
      admin_update_office: {
        Args: {
          _active: boolean
          _category: string
          _city: string
          _is_demo: boolean
          _name: string
          _office: string
        }
        Returns: undefined
      }
      admin_viewer_tag_set: {
        Args: {
          _on: boolean
          _reason: string
          _tag: string
          _viewer_email: string
        }
        Returns: Json
      }
      admin_weekly_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      age_band_of: {
        Args: { _birth: string }
        Returns: Database["public"]["Enums"]["age_band"]
      }
      amend_orphan_access: {
        Args: { _note?: string; _request: string; _scopes: string[] }
        Returns: Json
      }
      announce_dispute_end: {
        Args: { _sponsorship: string }
        Returns: undefined
      }
      announce_payment: {
        Args: {
          _amount: number
          _at?: string
          _currency: string
          _month?: string
          _quiet?: boolean
          _sponsorship: string
          _succeeded: boolean
        }
        Returns: undefined
      }
      api_claim_nonce: {
        Args: { _client: string; _nonce: string; _window_seconds?: number }
        Returns: boolean
      }
      api_finish_import: {
        Args: {
          _created: number
          _failed: number
          _job: string
          _result: Json
          _updated: number
        }
        Returns: undefined
      }
      api_orphan_cards: {
        Args: {
          _age_band?: string
          _client: string
          _country?: string
          _funding?: string
          _gender?: string
          _limit?: number
          _offset?: number
          _region?: string
        }
        Returns: Json
      }
      api_reserve_import: {
        Args: {
          _client: string
          _digest: string
          _key: string
          _received: number
          _source: string
          _stale_minutes?: number
        }
        Returns: Json
      }
      apply_due_sponsorship_transitions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      apply_early_refunds: {
        Args: { _provider: string; _ref: string; _sponsorship: string }
        Returns: number
      }
      approver_needs_mfa: { Args: { _country: string }; Returns: boolean }
      assign_enrollment_role: {
        Args: {
          _enrollment: string
          _note?: string
          _person_contact?: string
          _person_email?: string
          _person_name?: string
          _role: string
        }
        Returns: string
      }
      attach_care_org_document: {
        Args: {
          _file_name?: string
          _kind: string
          _mime?: string
          _org: string
          _path: string
          _size?: number
        }
        Returns: string
      }
      attach_guest_checkout:
        | {
            Args: { _checkout_id: string; _guest: string; _provider: string }
            Returns: undefined
          }
        | {
            Args: {
              _checkout_id: string
              _guest: string
              _method: string
              _provider: string
              _route_version: number
            }
            Returns: undefined
          }
      auth_email_locale: { Args: { _email: string }; Returns: string }
      awaits_manual_transfer: {
        Args: { _sponsorship: string }
        Returns: boolean
      }
      bank_refund_target: {
        Args: { _issue: string }
        Returns: Record<string, unknown>
      }
      billing_portal_opened: {
        Args: { _sponsorship: string; _user: string }
        Returns: undefined
      }
      billing_portal_ref: {
        Args: { _sponsorship: string; _user: string }
        Returns: Json
      }
      billing_state_apply: {
        Args: {
          _at: string
          _customer: string
          _customer_email?: string
          _next_charge: string
          _provider: string
          _sponsorship: string
          _status: string
          _subscription_id?: string
        }
        Returns: undefined
      }
      brand_name: { Args: Record<PropertyKey, never>; Returns: string }
      can_manage_orphan: { Args: { _orphan_id: string }; Returns: boolean }
      can_reach_office_folder: {
        Args: { _need: string; _path: string }
        Returns: boolean
      }
      can_reach_orphan_folder: { Args: { _path: string }; Returns: boolean }
      can_see_qualification: { Args: { _orphan: string }; Returns: boolean }
      can_upload_child_update: { Args: { _path: string }; Returns: boolean }
      can_view_child_update: { Args: { _path: string }; Returns: boolean }
      can_view_orphan_detail: { Args: { _orphan: string }; Returns: boolean }
      can_view_orphan_photo: { Args: { _path: string }; Returns: boolean }
      care_org_kyc_missing: { Args: { _org: string }; Returns: string[] }
      cash_unit: { Args: { _currency: string }; Returns: number }
      cc_address_verified: {
        Args: { _contact: string; _hash: string }
        Returns: boolean
      }
      cc_analytics: {
        Args: { _country: string; _days?: number }
        Returns: Json
      }
      cc_attribute_catalog_list: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cc_backfill: { Args: Record<PropertyKey, never>; Returns: Json }
      cc_body_due: { Args: { _id: string }; Returns: boolean }
      cc_business_add: {
        Args: { _hours: number; _start: string }
        Returns: string
      }
      cc_campaign_approve: {
        Args: { _hash: string; _id: string }
        Returns: Json
      }
      cc_campaign_auto_pause: { Args: { _id: string }; Returns: boolean }
      cc_campaign_breach: { Args: { _id: string }; Returns: string }
      cc_campaign_build: {
        Args: {
          _c: Omit<
            Database["public"]["Tables"]["cc_campaigns"]["Row"],
            Database["public"]["Tables"]["cc_campaigns"]["ComputedFields"]
          >
        }
        Returns: number
      }
      cc_campaign_cancel: {
        Args: { _id: string; _reason: string }
        Returns: Json
      }
      cc_campaign_check: {
        Args: {
          _c: Omit<
            Database["public"]["Tables"]["cc_campaigns"]["Row"],
            Database["public"]["Tables"]["cc_campaigns"]["ComputedFields"]
          >
        }
        Returns: string
      }
      cc_campaign_counts: { Args: { _id: string }; Returns: Json }
      cc_campaign_hash: {
        Args: {
          _c: Omit<
            Database["public"]["Tables"]["cc_campaigns"]["Row"],
            Database["public"]["Tables"]["cc_campaigns"]["ComputedFields"]
          >
        }
        Returns: string
      }
      cc_campaign_list: { Args: Record<PropertyKey, never>; Returns: Json }
      cc_campaign_log: {
        Args: { _action: string; _detail: Json; _id: string }
        Returns: undefined
      }
      cc_campaign_options: { Args: Record<PropertyKey, never>; Returns: Json }
      cc_campaign_pause: {
        Args: { _id: string; _reason: string }
        Returns: Json
      }
      cc_campaign_preview: { Args: { _id: string }; Returns: Json }
      cc_campaign_render: {
        Args: { _country: string; _locale: string; _text: string }
        Returns: string
      }
      cc_campaign_resume: {
        Args: { _id: string; _note: string }
        Returns: Json
      }
      cc_campaign_return: {
        Args: { _id: string; _note: string }
        Returns: Json
      }
      cc_campaign_row: {
        Args: { _id: string }
        Returns: {
          ack_bounces: number
          ack_complaints: number
          approved_at: string | null
          approved_by: string | null
          auto_paused: boolean
          batch_minutes: number
          batch_size: number
          bounce_limit_pct: number
          channel: string
          complaint_limit_pct: number
          config_hash: string
          created_at: string
          created_by: string
          editors: string[]
          finished_at: string | null
          holdout_pct: number
          id: string
          last_batch_at: string | null
          name_ar: string
          name_en: string | null
          paused_at: string | null
          paused_reason: string | null
          purpose: string
          review_note: string | null
          segment_id: string
          snapshot_id: string
          started_at: string | null
          starts_at: string
          status: string
          submitted_by: string | null
          submitted_hash: string | null
          template_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "cc_campaigns"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cc_campaign_save: {
        Args: {
          _batch_minutes: number
          _batch_size: number
          _bounce_pct: number
          _complaint_pct: number
          _holdout: number
          _id: string
          _name_ar: string
          _name_en: string
          _snapshot: string
          _starts_at: string
          _template: string
        }
        Returns: Json
      }
      cc_campaign_submit: { Args: { _id: string }; Returns: Json }
      cc_campaigns_tick: { Args: { _now?: string }; Returns: Json }
      cc_can_see: { Args: { _country: string }; Returns: boolean }
      cc_cell: { Args: { _n: number }; Returns: Json }
      cc_cell_amount: { Args: { _amount: number; _n: number }; Returns: Json }
      cc_clean_names: { Args: { _names: string[] }; Returns: string[] }
      cc_consent_record: {
        Args: {
          _action: string
          _basis?: string
          _channel?: string
          _contact: string
          _evidence?: Json
          _purpose: string
          _source: string
          _text_version?: number
        }
        Returns: undefined
      }
      cc_consent_set: {
        Args: {
          _action: string
          _channel?: string
          _contact: string
          _note?: string
          _purpose: string
          _text_version?: number
        }
        Returns: Json
      }
      cc_consent_state: { Args: { _contact: string }; Returns: Json }
      cc_consent_text_approve: { Args: { _id: string }; Returns: Json }
      cc_consent_text_current: {
        Args: { _channel?: string; _purpose: string }
        Returns: Json
      }
      cc_consent_text_draft: {
        Args: {
          _body_ar: string
          _body_en: string
          _channel: string
          _effective_from?: string
          _purpose: string
        }
        Returns: Json
      }
      cc_contact_address_hash: { Args: { _id: string }; Returns: string }
      cc_contact_card: { Args: { _id: string }; Returns: Json }
      cc_contact_consent: { Args: { _contact: string }; Returns: Json }
      cc_contact_email: { Args: { _id: string }; Returns: string }
      cc_contact_for_address: {
        Args: { _email: string; _locale: string; _source: string }
        Returns: string
      }
      cc_contact_get: { Args: { _id: string }; Returns: Json }
      cc_contact_hashes: { Args: { _id: string }; Returns: string[] }
      cc_contact_mark_sample: {
        Args: { _contact: string; _reason: string; _sample: boolean }
        Returns: undefined
      }
      cc_contact_protected: { Args: { _contact: string }; Returns: boolean }
      cc_contact_reveal: {
        Args: { _id: string; _reason: string }
        Returns: string
      }
      cc_contact_sample_state: { Args: { _contact: string }; Returns: Json }
      cc_contact_search: {
        Args: {
          _country?: string
          _email?: string
          _kind?: string
          _limit?: number
        }
        Returns: Json
      }
      cc_contact_tickets: { Args: { _id: string }; Returns: Json }
      cc_contact_timeline: {
        Args: { _id: string; _limit?: number }
        Returns: Json
      }
      cc_contact_visible: { Args: { _contact: string }; Returns: boolean }
      cc_conversation_open: {
        Args: {
          _category: string
          _channel: string
          _contact: string
          _country: string
          _subject: string
        }
        Returns: string
      }
      cc_default_purpose: {
        Args: {
          _entity: string
          _guest_mail: string
          _kind: Database["public"]["Enums"]["notification_kind"]
          _user: string
        }
        Returns: string
      }
      cc_dsr_check: {
        Args: { _id: string; _reason: string }
        Returns: {
          country: string | null
          created_at: string
          email_hash: string | null
          erased_at: string | null
          id: string
          is_sample: boolean
          kind: string
          lifecycle: string
          locale: string
          merged_into: string | null
          payer_country: string | null
          source: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "cc_contacts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cc_dsr_erase: {
        Args: { _confirm: boolean; _id: string; _reason: string }
        Returns: Json
      }
      cc_dsr_export: { Args: { _id: string; _reason: string }; Returns: Json }
      cc_dsr_list: { Args: { _id: string }; Returns: Json }
      cc_email_hash: { Args: { _email: string }; Returns: string }
      cc_enqueue: {
        Args: {
          _body?: string
          _campaign?: string
          _channel?: string
          _contact: string
          _dedupe?: string
          _email?: string
          _entity?: string
          _entity_id?: string
          _kind: Database["public"]["Enums"]["notification_kind"]
          _link?: string
          _min_level?: string
          _purpose: string
          _title: string
        }
        Returns: Json
      }
      cc_family: { Args: { _id: string }; Returns: string[] }
      cc_gate: {
        Args: {
          _channel: string
          _contact: string
          _exclude?: string
          _guest?: boolean
          _min_level?: string
          _purpose: string
        }
        Returns: string
      }
      cc_gate_pending: { Args: Record<PropertyKey, never>; Returns: number }
      cc_hard_suppressed: { Args: { _hash: string }; Returns: boolean }
      cc_inbound_ingest: {
        Args: {
          _attachment_names?: string[]
          _body: string
          _from_email: string
          _provider_message_id: string
          _reply_token: string
          _subject: string
        }
        Returns: Json
      }
      cc_intake_allow: {
        Args: { _key_hash: string; _kind: string; _per_hour: number }
        Returns: boolean
      }
      cc_is_guest_row: {
        Args: { _entity: string; _guest_mail: string; _user: string }
        Returns: boolean
      }
      cc_is_safeguarding_officer: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      cc_is_sample: { Args: { _contact: string }; Returns: boolean }
      cc_journey_approve: {
        Args: { _ethics_ack: boolean; _hash: string; _id: string }
        Returns: Json
      }
      cc_journey_check: {
        Args: {
          _key: string
          _name_ar: string
          _name_en: string
          _steps: Json
          _trigger: string
        }
        Returns: string
      }
      cc_journey_end: {
        Args: { _e: string; _reason: string; _state: string }
        Returns: undefined
      }
      cc_journey_event: {
        Args: {
          _e: string
          _event: string
          _n?: string
          _outcome: string
          _step: string
        }
        Returns: undefined
      }
      cc_journey_hash: { Args: { _id: string }; Returns: string }
      cc_journey_list: { Args: Record<PropertyKey, never>; Returns: Json }
      cc_journey_render: {
        Args: {
          _country: string
          _t: Omit<
            Database["public"]["Tables"]["cc_campaign_templates"]["Row"],
            Database["public"]["Tables"]["cc_campaign_templates"]["ComputedFields"]
          >
        }
        Returns: {
          body: string
          title: string
        }[]
      }
      cc_journey_return: { Args: { _id: string; _note: string }; Returns: Json }
      cc_journey_row: {
        Args: { _id: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          content_hash: string
          created_at: string
          created_by: string | null
          editors: string[]
          ethics_ack: boolean
          id: string
          key: string
          name_ar: string
          name_en: string
          purpose: string
          review_note: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          submitted_hash: string | null
          system: boolean
          trigger: string
          updated_at: string
          version: number
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "cc_journeys"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cc_journey_run_guest: { Args: { _limit?: number }; Returns: Json }
      cc_journey_run_reports: { Args: { _limit?: number }; Returns: Json }
      cc_journey_save: {
        Args: {
          _key: string
          _name_ar: string
          _name_en: string
          _steps: Json
          _trigger: string
        }
        Returns: Json
      }
      cc_journey_sponsorship_live: { Args: { _s: string }; Returns: boolean }
      cc_journey_submit: { Args: { _id: string }; Returns: Json }
      cc_journey_templates_ok: {
        Args: {
          _j: Omit<
            Database["public"]["Tables"]["cc_journeys"]["Row"],
            Database["public"]["Tables"]["cc_journeys"]["ComputedFields"]
          >
        }
        Returns: string
      }
      cc_journeys_tick: { Args: { _limit?: number }; Returns: Json }
      cc_level_allows: {
        Args: { _purpose: string; _recipient: string; _required: string }
        Returns: boolean
      }
      cc_level_rank: { Args: { _level: string }; Returns: number }
      cc_link_guest_support: { Args: { _gid: string }; Returns: string }
      cc_link_pledge: { Args: { _pid: string }; Returns: string }
      cc_local_day: { Args: { _t: string }; Returns: string }
      cc_log: {
        Args: { _action: string; _contact: string; _detail: Json }
        Returns: undefined
      }
      cc_mask_text: { Args: { _s: string }; Returns: string }
      cc_member_contact: { Args: { _uid: string }; Returns: string }
      cc_merge_decide: {
        Args: { _approve: boolean; _proposal: string }
        Returns: string
      }
      cc_merge_proposals_open: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cc_merge_propose: {
        Args: { _from: string; _into: string; _reason: string }
        Returns: string
      }
      cc_merge_undo: {
        Args: { _proposal: string; _reason: string }
        Returns: string
      }
      cc_message_line: {
        Args: {
          n: Omit<
            Database["public"]["Tables"]["notifications"]["Row"],
            Database["public"]["Tables"]["notifications"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      cc_message_out: {
        Args: {
          _author: string
          _body: string
          _conversation: string
          _notification: string
        }
        Returns: string
      }
      cc_metrics_rollup: { Args: { _day: string }; Returns: number }
      cc_metrics_tick: { Args: Record<PropertyKey, never>; Returns: Json }
      cc_note_add: { Args: { _body: string; _id: string }; Returns: number }
      cc_notification_contact: {
        Args: {
          _email: string
          _entity: string
          _entity_id: string
          _user: string
        }
        Returns: string
      }
      cc_notification_writers: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      cc_provider_event: {
        Args: {
          _email: string
          _event_id: string
          _provider: string
          _type: string
        }
        Returns: Json
      }
      cc_purged_text: { Args: Record<PropertyKey, never>; Returns: string }
      cc_quiet_at: { Args: { _at: string; _country: string }; Returns: boolean }
      cc_recipient_level: { Args: { _contact: string }; Returns: string }
      cc_refresh: { Args: { _id: string }; Returns: undefined }
      cc_reply_mail_token: {
        Args: { _notification: string; _token_hash: string }
        Returns: boolean
      }
      cc_reply_send: { Args: { _id: string; _template: string }; Returns: Json }
      cc_resolve: { Args: { _id: string }; Returns: string }
      cc_retention_days: { Args: { _key: string }; Returns: number }
      cc_retention_sweep: { Args: { _limit?: number }; Returns: Json }
      cc_reveal_daily_cap: { Args: Record<PropertyKey, never>; Returns: number }
      cc_rules_check: {
        Args: { _purpose: string; _rules: Json }
        Returns: string
      }
      cc_rules_min_level: { Args: { _rules: Json }; Returns: string }
      cc_rules_sql: { Args: { _rules: Json }; Returns: string }
      cc_safeguarding_erasure_settle: {
        Args: { _purge: boolean; _reason: string; _ticket: string }
        Returns: undefined
      }
      cc_safeguarding_erasure_wait: {
        Args: { _contact: string }
        Returns: undefined
      }
      cc_safeguarding_erasure_waiting: {
        Args: { _ticket: string }
        Returns: boolean
      }
      cc_safeguarding_escalate: {
        Args: { _id: string; _note: string; _reference: string; _to: string }
        Returns: number
      }
      cc_saved_reply_archive: { Args: { _id: string }; Returns: undefined }
      cc_saved_reply_can_edit: { Args: { _country: string }; Returns: boolean }
      cc_saved_reply_list: { Args: Record<PropertyKey, never>; Returns: Json }
      cc_saved_reply_save: {
        Args: {
          _body_ar: string
          _body_en: string
          _country: string
          _id: string
          _title: string
        }
        Returns: string
      }
      cc_scoped: {
        Args: { _id: string; _need: string }
        Returns: {
          country: string | null
          created_at: string
          email_hash: string | null
          erased_at: string | null
          id: string
          is_sample: boolean
          kind: string
          lifecycle: string
          locale: string
          merged_into: string | null
          payer_country: string | null
          source: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "cc_contacts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cc_seg_can: {
        Args: { _need: string; _scope: string[] }
        Returns: boolean
      }
      cc_segment_archive: { Args: { _id: string }; Returns: undefined }
      cc_segment_eval: {
        Args: {
          _s: Omit<
            Database["public"]["Tables"]["cc_segments"]["Row"],
            Database["public"]["Tables"]["cc_segments"]["ComputedFields"]
          >
        }
        Returns: {
          contact_id: string
          country: string
          reason: string
        }[]
      }
      cc_segment_freeze: { Args: { _id: string }; Returns: Json }
      cc_segment_gate: {
        Args: { _contact: string; _min_level: string; _purpose: string }
        Returns: string
      }
      cc_segment_list: { Args: Record<PropertyKey, never>; Returns: Json }
      cc_segment_preview: { Args: { _id: string }; Returns: Json }
      cc_segment_save: {
        Args: {
          _id: string
          _name_ar: string
          _name_en: string
          _purpose: string
          _rules: Json
          _scope: string[]
        }
        Returns: string
      }
      cc_segment_scoped: {
        Args: { _id: string; _need: string }
        Returns: {
          archived_at: string | null
          country_scope: string[] | null
          created_at: string
          id: string
          min_level: string
          name_ar: string
          name_en: string | null
          owner: string
          purpose: string
          rules: NonNullable<Json>
          updated_at: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "cc_segments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cc_service_templates_list: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cc_sla_due: {
        Args: { _category: string; _from: string; _priority: string }
        Returns: string[]
      }
      cc_sla_hours: {
        Args: { _category: string; _priority: string }
        Returns: number[]
      }
      cc_suppression_add: {
        Args: { _email: string; _note: string; _reason: string; _scope: string }
        Returns: Json
      }
      cc_template_approve: {
        Args: { _ethics_ack: boolean; _hash: string; _id: string }
        Returns: Json
      }
      cc_template_approved: {
        Args: { _key: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          body_ar: string
          body_en: string
          channel: string
          content_hash: string
          created_at: string
          created_by: string
          editors: string[]
          ethics_ack: boolean
          id: string
          key: string
          min_level: string
          purpose: string
          review_note: string | null
          status: string
          subject_ar: string
          subject_en: string
          submitted_at: string | null
          submitted_by: string | null
          submitted_hash: string | null
          updated_at: string
          vars: string[]
          version: number
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "cc_campaign_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cc_template_check: {
        Args: {
          _body_ar: string
          _body_en: string
          _min_level: string
          _purpose: string
          _subject_ar: string
          _subject_en: string
          _vars: string[]
        }
        Returns: string
      }
      cc_template_hash: {
        Args: {
          _t: Omit<
            Database["public"]["Tables"]["cc_campaign_templates"]["Row"],
            Database["public"]["Tables"]["cc_campaign_templates"]["ComputedFields"]
          >
        }
        Returns: string
      }
      cc_template_list: { Args: Record<PropertyKey, never>; Returns: Json }
      cc_template_return: {
        Args: { _id: string; _note: string }
        Returns: Json
      }
      cc_template_row: {
        Args: { _id: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          body_ar: string
          body_en: string
          channel: string
          content_hash: string
          created_at: string
          created_by: string
          editors: string[]
          ethics_ack: boolean
          id: string
          key: string
          min_level: string
          purpose: string
          review_note: string | null
          status: string
          subject_ar: string
          subject_en: string
          submitted_at: string | null
          submitted_by: string | null
          submitted_hash: string | null
          updated_at: string
          vars: string[]
          version: number
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "cc_campaign_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cc_template_save: {
        Args: {
          _body_ar: string
          _body_en: string
          _key: string
          _min_level: string
          _purpose: string
          _subject_ar: string
          _subject_en: string
          _vars: string[]
        }
        Returns: Json
      }
      cc_template_submit: { Args: { _id: string }; Returns: Json }
      cc_ticket_assign: {
        Args: { _assignee: string; _id: string }
        Returns: undefined
      }
      cc_ticket_breach: {
        Args: {
          _t: Omit<
            Database["public"]["Tables"]["cc_tickets"]["Row"],
            Database["public"]["Tables"]["cc_tickets"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      cc_ticket_close: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      cc_ticket_event: {
        Args: { _data: Json; _t: string; _type: string }
        Returns: undefined
      }
      cc_ticket_flag_safeguarding: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      cc_ticket_get: { Args: { _id: string }; Returns: Json }
      cc_ticket_list: {
        Args: { _limit?: number; _view: string }
        Returns: Json
      }
      cc_ticket_merge: {
        Args: { _source: string; _target: string }
        Returns: undefined
      }
      cc_ticket_note: { Args: { _body: string; _id: string }; Returns: string }
      cc_ticket_open_check: {
        Args: {
          _t: Omit<
            Database["public"]["Tables"]["cc_tickets"]["Row"],
            Database["public"]["Tables"]["cc_tickets"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      cc_ticket_reply: {
        Args: { _body: string; _id: string; _template: string }
        Returns: Json
      }
      cc_ticket_scoped: {
        Args: { _id: string; _need: string }
        Returns: {
          assignee: string | null
          category: string
          close_reason: string | null
          conversation_id: string
          country: string | null
          created_at: string
          escalated_at: string | null
          first_responded_at: string | null
          first_response_due: string
          id: string
          merged_into: string | null
          priority: string
          resolve_due: string
          resolved_at: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "cc_tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cc_ticket_set_priority: {
        Args: { _id: string; _priority: string }
        Returns: undefined
      }
      cc_ticket_set_status: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      cc_token_hash:
        | {
            Args: { _token: string }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.cc_token_hash(_token => text), public.cc_token_hash(_token => uuid). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
          }
        | {
            Args: { _token: string }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.cc_token_hash(_token => text), public.cc_token_hash(_token => uuid). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
          }
      cc_tone_flags: { Args: { _text: string }; Returns: string[] }
      cc_tone_normalize: { Args: { _t: string }; Returns: string }
      cc_tpl_admin: { Args: Record<PropertyKey, never>; Returns: undefined }
      cc_unsubscribe_mint: { Args: { _user: string }; Returns: string }
      cc_user_can_act: {
        Args: {
          _t: Omit<
            Database["public"]["Tables"]["cc_tickets"]["Row"],
            Database["public"]["Tables"]["cc_tickets"]["ComputedFields"]
          >
          _user: string
        }
        Returns: boolean
      }
      cc_user_email_hash: { Args: { _uid: string }; Returns: string }
      certify_supervisor: {
        Args: {
          _independence?: number
          _level?: string
          _note?: string
          _user: string
        }
        Returns: Json
      }
      certify_supervisor_by_email: {
        Args: {
          _email: string
          _independence?: number
          _level?: string
          _note?: string
        }
        Returns: Json
      }
      charge_held_month_tick: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      charge_hold_can_send: { Args: { _sponsorship: string }; Returns: boolean }
      charge_hold_moot: { Args: { _sponsorship: string }; Returns: string }
      charge_hold_needs_officer: {
        Args: { _sponsorship: string }
        Returns: boolean
      }
      charge_hold_pending: {
        Args: { _ids: string[] }
        Returns: {
          amount: number
          currency: string
          detail: Json
          sponsorship_id: string
        }[]
      }
      charge_hold_raise: { Args: { _ids: string[] }; Returns: number }
      charge_hold_shown: { Args: { _sponsorship: string }; Returns: Json }
      charge_hold_touch: { Args: { _ids: string[] }; Returns: undefined }
      charge_issue_resolve: {
        Args: { _kinds: string[]; _note: string; _sponsorship: string }
        Returns: undefined
      }
      charge_mistake_notice: {
        Args: {
          _amount: number
          _at: string
          _currency: string
          _month: string
          _sponsorship: string
        }
        Returns: undefined
      }
      charge_pauses_due: {
        Args: { _limit?: number; _skip?: string[] }
        Returns: {
          action: string
          provider: string
          provider_subscription_id: string
          stop_id: string
        }[]
      }
      charge_resume_begin: {
        Args: { _sponsorship: string; _user: string }
        Returns: Json
      }
      charge_stop_confirmed: {
        Args: { _sponsorship: string }
        Returns: undefined
      }
      charge_stop_mistake: {
        Args: { _payment: string; _sponsorship: string }
        Returns: undefined
      }
      charge_stop_resumed: { Args: { _sponsorship: string }; Returns: string }
      charge_stop_verdict: {
        Args: { _at: string; _sponsorship: string }
        Returns: string
      }
      child_access_alert_threshold: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      child_access_log_sweep: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      child_access_reader: { Args: { _country: string }; Returns: boolean }
      child_access_record: {
        Args: { _orphan: string; _scopes: string[] }
        Returns: undefined
      }
      child_access_summary: { Args: { _orphan: string }; Returns: Json }
      child_exit_label: { Args: { _reason: string }; Returns: string }
      child_exit_reasons: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      child_exit_sentence: { Args: { _reason: string }; Returns: string }
      child_exits_money: { Args: Record<PropertyKey, never>; Returns: Json }
      child_funding_apply: { Args: { _orphan: string }; Returns: undefined }
      child_profile_active_sponsor: {
        Args: { _orphan: string; _user: string }
        Returns: boolean
      }
      child_profile_admin_strong: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      child_profile_audit_sweep: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      child_profile_can: {
        Args: { _orphan: string; _section: string; _user: string }
        Returns: boolean
      }
      child_profile_entries_list: { Args: { _orphan: string }; Returns: Json }
      child_profile_entry_add: {
        Args: {
          _body: string
          _date?: string
          _orphan: string
          _section: string
        }
        Returns: Json
      }
      child_profile_entry_settle: {
        Args: { _approve: boolean; _entry: string; _note: string }
        Returns: Json
      }
      child_profile_insert_grant: {
        Args: {
          _expires: string
          _orphan: string
          _reason: string
          _request: string
          _section: string
          _tags: string[]
          _viewer: string
        }
        Returns: string
      }
      child_profile_notify_decision: {
        Args: { _approved: boolean; _request: string }
        Returns: undefined
      }
      child_profile_photo_consent_ok: {
        Args: { _orphan: string }
        Returns: boolean
      }
      child_profile_propose_photos: {
        Args: {
          _expires: string
          _orphan: string
          _reason: string
          _request: string
          _tags: string[]
          _viewer: string
        }
        Returns: string
      }
      child_profile_request: {
        Args: { _orphan: string; _reason: string; _section: string }
        Returns: Json
      }
      child_profile_section_data: {
        Args: {
          _o: Omit<
            Database["public"]["Tables"]["orphans"]["Row"],
            Database["public"]["Tables"]["orphans"]["ComputedFields"]
          >
          _section: string
        }
        Returns: Json
      }
      child_profile_section_ok: { Args: { _s: string }; Returns: boolean }
      child_profile_tags_clean: { Args: { _tags: string[] }; Returns: string[] }
      child_profile_user_by_email: { Args: { _email: string }; Returns: string }
      child_profile_view: { Args: { _orphan: string }; Returns: Json }
      child_update_children: {
        Args: { _country: string; _q?: string }
        Returns: Json
      }
      child_update_create: {
        Args: {
          _caption_ar: string
          _caption_en: string
          _consent: boolean
          _duration?: number
          _kind: string
          _orphan: string
          _path: string
          _poster?: string
        }
        Returns: Json
      }
      child_update_orphan_of: { Args: { _path: string }; Returns: string }
      child_update_path_ok: {
        Args: { _exts: string[]; _orphan: string; _path: string }
        Returns: boolean
      }
      child_update_queue: {
        Args: { _after?: Json; _country?: string; _limit?: number }
        Returns: Json
      }
      child_update_review: {
        Args: { _decision: string; _id: string; _reason?: string }
        Returns: Json
      }
      child_update_upload_quota: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      child_updates_pending_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      child_updates_retention_done: {
        Args: { _archive_days?: number; _ids: string[] }
        Returns: Json
      }
      child_updates_retention_due: {
        Args: { _archive_days?: number; _limit?: number }
        Returns: Json
      }
      child_updates_retention_ids: {
        Args: { _archive_days: number }
        Returns: {
          id: string
          reason: string
        }[]
      }
      child_updates_stray_done: {
        Args: { _deleted: number }
        Returns: undefined
      }
      child_updates_stray_objects: { Args: { _limit?: number }; Returns: Json }
      child_viewer_has_tag: {
        Args: { _tag: string; _user: string }
        Returns: boolean
      }
      circle_role_is_live: {
        Args: {
          _approval: string
          _ended: string
          _expires: string
          _person: string
        }
        Returns: boolean
      }
      circle_role_renewal_window: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      circle_role_withheld_scopes: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      claim_email_batch: {
        Args: {
          _lease_seconds?: number
          _limit?: number
          _max_attempts?: number
        }
        Returns: {
          attempts: number
          body: string
          entity: string
          guest_support_id: string
          id: string
          kind: Database["public"]["Enums"]["notification_kind"]
          link: string
          locale: string
          recipient: string
          title: string
          unsubscribe_token: string
        }[]
      }
      claim_guest_support: { Args: { _token_hash: string }; Returns: Json }
      claim_guest_support_base: { Args: { _token_hash: string }; Returns: Json }
      claim_guest_support_core: { Args: { _token_hash: string }; Returns: Json }
      claim_guest_support_core_open: {
        Args: { _token_hash: string }
        Returns: Json
      }
      claim_guest_support_cross: {
        Args: { _code: string; _consent: boolean; _token_hash: string }
        Returns: Json
      }
      claimed_first_month: {
        Args: { _sponsorship: string }
        Returns: {
          amount: number
          charges_count: number
          claim_channel: string | null
          claim_deadline: string | null
          claimed_at: string | null
          claimed_by: string | null
          country_code: string
          created_at: string
          currency: string
          display_amount: number | null
          display_as_of: string | null
          display_currency: string | null
          display_rate: number | null
          fund_level: string | null
          fund_office_id: string | null
          group_id: string | null
          id: string
          ip_hash: string | null
          kind: string
          next_charge_at: string | null
          org_id: string | null
          orphan_id: string | null
          paid_amount: number | null
          paid_at: string | null
          paid_currency: string | null
          payer_country: string | null
          payer_country_source: string | null
          payer_email: string | null
          payer_phone_e164: string | null
          pledge_id: string | null
          provider: string | null
          provider_checkout_id: string | null
          provider_customer_id: string | null
          provider_payment_id: string | null
          provider_subscription_id: string | null
          receipt_no: string | null
          recurring: boolean
          refunded_amount: number
          region: string | null
          reserved_until: string | null
          review_note: string | null
          review_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          route_method: string | null
          route_version: number | null
          sponsorship_id: string | null
          started_by: string | null
          status: string
          status_before_dispute: string | null
          sub_stop_attempts: number
          sub_stop_error: string | null
          sub_stop_state: string | null
          subscription_status: string | null
          subscription_status_at: string | null
          support_kind: string
          target_type: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "guest_supports"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      close_pending_payments: {
        Args: { _reason: string; _sponsorship: string }
        Returns: number
      }
      cohort_is_safe: { Args: { _orphan: string }; Returns: boolean }
      cohort_min: { Args: Record<PropertyKey, never>; Returns: number }
      cohort_safety: {
        Args: Record<PropertyKey, never>
        Returns: {
          orphan_id: string
          safe: boolean
        }[]
      }
      comm_can_send: {
        Args: { _channel: string; _contact: string; _purpose: string }
        Returns: string
      }
      confirm_manual_transfer: {
        Args: {
          _accept_mismatch?: boolean
          _bank_reference: string
          _currency: string
          _note?: string
          _received_amount: number
          _sponsorship: string
          _value_date: string
        }
        Returns: Json
      }
      consent_statement: {
        Args: { _decision: string; _subject: string }
        Returns: string
      }
      contact_gift_dedications: {
        Args: { _contact: string }
        Returns: string[]
      }
      country_can: {
        Args: { _country: string; _need: string }
        Returns: boolean
      }
      country_child_file: { Args: { _orphan: string }; Returns: Json }
      country_staff_list: { Args: { _country: string }; Returns: Json }
      country_staff_set: {
        Args: { _country: string; _email: string; _role: string }
        Returns: Json
      }
      create_api_client:
        | {
            Args: {
              _hash: string
              _key: string
              _name: string
              _org: string
              _prefix: string
              _salt: string
              _scopes: string[]
            }
            Returns: Json
          }
        | {
            Args: {
              _hash: string
              _key: string
              _name: string
              _org: string
              _prefix: string
              _salt: string
              _scopes: string[]
              _source: string
            }
            Returns: Json
          }
      create_guest_child_support: {
        Args: {
          _amount: number
          _currency: string
          _ip_hash?: string
          _orphan: string
          _payer_country?: string
          _payer_country_source?: string
          _token_hash: string
        }
        Returns: string
      }
      create_guest_support: {
        Args: {
          _account?: string
          _amount: number
          _country?: string
          _currency: string
          _ip_hash?: string
          _payer_country?: string
          _payer_country_source?: string
          _support_kind: string
          _target: string
          _target_type: string
          _token_hash?: string
        }
        Returns: string
      }
      create_orphan_intake: { Args: { _payload: Json }; Returns: Json }
      create_support_pledge: {
        Args: {
          _amount: number
          _country?: string
          _currency?: string
          _elapsed?: number
          _kind: string
          _note?: string
          _payer_country?: string
          _target: string
          _target_type: string
        }
        Returns: string
      }
      data_entry_check_person: { Args: { _row: Json }; Returns: Json }
      data_entry_insert_person: {
        Args: { _check: Json; _row: Json }
        Returns: Json
      }
      data_entry_norm: { Args: { _t: string }; Returns: string }
      data_entry_region: {
        Args: { _country: string; _region: string }
        Returns: string
      }
      data_entry_require_admin: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      data_entry_synced_source: { Args: { _orphan: string }; Returns: string }
      decide_enrollment_role: {
        Args: {
          _days?: number
          _decision: string
          _note?: string
          _role: string
        }
        Returns: Json
      }
      decide_orphan_access: {
        Args: {
          _days?: number
          _decision: string
          _note?: string
          _request: string
          _scopes?: string[]
        }
        Returns: Json
      }
      default_operating_currency: { Args: { _code: string }; Returns: string }
      delivery_overdue_alerts_tick: {
        Args: { _limit?: number }
        Returns: number
      }
      delivery_overdue_days: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      desk_draft_clean: { Args: { _entry: Json }; Returns: Json }
      desk_draft_delete: {
        Args: { _country: string; _id: string }
        Returns: Json
      }
      desk_draft_list: { Args: { _country: string }; Returns: Json }
      desk_draft_save: {
        Args: { _country: string; _entry: Json; _id?: string }
        Returns: Json
      }
      desk_duplicate_hints: {
        Args: { _country: string; _name: string }
        Returns: Json
      }
      donor_entity_dashboard: { Args: { _entity: string }; Returns: Json }
      donor_entity_pledges: { Args: { _entity: string }; Returns: Json }
      donor_members_list: { Args: { _entity: string }; Returns: Json }
      donor_set_member: {
        Args: { _email: string; _entity: string; _role: string }
        Returns: undefined
      }
      email_erased: { Args: { _at: string; _email: string }; Returns: boolean }
      end_enrollment_role: {
        Args: { _note?: string; _role: string }
        Returns: undefined
      }
      enrollment_assessments: { Args: { _enrollment: string }; Returns: Json }
      enrollment_detail: { Args: { _enrollment: string }; Returns: Json }
      enrollment_has_consent: {
        Args: { _enrollment: string }
        Returns: boolean
      }
      enrollment_supervisor: { Args: { _enrollment: string }; Returns: string }
      enrollment_supervisor_standing: {
        Args: { _enrollment: string }
        Returns: Json
      }
      enrollment_unit_progress: { Args: { _enrollment: string }; Returns: Json }
      expire_guest_checkouts: {
        Args: { _older_than?: string }
        Returns: number
      }
      expire_stale_checkouts: {
        Args: { _older_than?: string }
        Returns: number
      }
      family_wait_days: { Args: Record<PropertyKey, never>; Returns: number }
      four_eyes_refusal: {
        Args: { _action: string; _detail: Json; _orphan: string }
        Returns: Json
      }
      freeze_actor_hidden: {
        Args: { _detail: Json; _kind: string }
        Returns: boolean
      }
      fund_allocation_donor_place: {
        Args: { _country: string; _office: string; _region: string }
        Returns: string
      }
      fund_allocation_lock: { Args: { _id: string }; Returns: undefined }
      fund_allocation_report: { Args: { _country?: string }; Returns: Json }
      fund_import_resolve: { Args: { _ref: string }; Returns: Json }
      fund_level_of_target: { Args: { _target: string }; Returns: string }
      fund_source_scope: { Args: { _id: string; _kind: string }; Returns: Json }
      fx_convert: {
        Args: { _amount: number; _from: string; _to: string }
        Returns: {
          as_of: string
          converted: number
          indicative: boolean
          pair: string
          rate: number
          source: string
        }[]
      }
      fx_max_age_days: { Args: Record<PropertyKey, never>; Returns: number }
      fx_quote_check: {
        Args: { _from: string; _id: string; _to: string }
        Returns: Json
      }
      fx_source_is_seed: { Args: { _source: string }; Returns: boolean }
      geo_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      get_orphan_intake: { Args: { _orphan: string }; Returns: Json }
      golden_accepts_new_support: {
        Args: { _orphan: string }
        Returns: boolean
      }
      golden_alert: {
        Args: {
          _code: string
          _country: string
          _detail: Json
          _field: string
          _orphan: string
          _role: string
          _severity: string
          _source: string
          _subject: string
        }
        Returns: undefined
      }
      golden_canon: { Args: { _t: string }; Returns: string }
      golden_close_conflict: {
        Args: {
          _actor: string
          _field: string
          _orphan: string
          _resolution: string
        }
        Returns: undefined
      }
      golden_create_from_queue: {
        Args: {
          _actor: string
          _q: Omit<
            Database["public"]["Tables"]["source_link_queue"]["Row"],
            Database["public"]["Tables"]["source_link_queue"]["ComputedFields"]
          >
        }
        Returns: string
      }
      golden_distance: { Args: { _a: string; _b: string }; Returns: number }
      golden_effective_owner: {
        Args: { _mode: string; _owner: string }
        Returns: string
      }
      golden_evaluate: {
        Args: { _field: string; _orphan: string }
        Returns: undefined
      }
      golden_ingest: {
        Args: { _client: string; _country: string; _records: Json }
        Returns: Json
      }
      golden_ingest_core: {
        Args: {
          _actor: string
          _country: string
          _records: Json
          _role: string
          _source: string
        }
        Returns: Json
      }
      golden_link_candidates: {
        Args: { _country: string; _fields: Json; _source: string }
        Returns: string[]
      }
      golden_link_from_queue: {
        Args: {
          _actor: string
          _method: string
          _orphan: string
          _q: Omit<
            Database["public"]["Tables"]["source_link_queue"]["Row"],
            Database["public"]["Tables"]["source_link_queue"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      golden_normalize: { Args: { _field: string; _v: Json }; Returns: Json }
      golden_office_mode: { Args: { _country: string }; Returns: string }
      golden_open_conflict: {
        Args: {
          _current: Json
          _field: string
          _kind: string
          _office: Json
          _orphan: string
          _proposed: Json
          _risk: string
          _wamy: Json
        }
        Returns: undefined
      }
      golden_same: { Args: { _a: Json; _b: Json }; Returns: boolean }
      golden_trust: { Args: { _orphan: string }; Returns: Json }
      golden_trust_shown: {
        Args: { _admin: boolean; _orphan: string }
        Returns: Json
      }
      golden_try_date: { Args: { _v: string }; Returns: string }
      golden_valid: { Args: { _field: string; _v: Json }; Returns: boolean }
      golden_verified_count: { Args: { _country: string }; Returns: number }
      golden_write_column: {
        Args: { _col: string; _orphan: string; _v: Json }
        Returns: boolean
      }
      guardian_children_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      guardian_consent_enrollment: { Args: { _role: string }; Returns: string }
      guardian_orphans: { Args: Record<PropertyKey, never>; Returns: Json }
      guardian_set_photo_consent: {
        Args: { _orphan: string; _state: string }
        Returns: string
      }
      guest_amount_cap:
        | { Args: Record<PropertyKey, never>; Returns: number }
        | { Args: { _currency: string }; Returns: number }
      guest_cancel_monthly: {
        Args: { _guest: string; _token_hash: string }
        Returns: Json
      }
      guest_child_free: {
        Args: { _except?: string; _orphan: string }
        Returns: boolean
      }
      guest_claim_bad_code: { Args: { _token_hash: string }; Returns: number }
      guest_claim_begin: { Args: { _token_hash: string }; Returns: Json }
      guest_claim_elevated: { Args: { _uid: string }; Returns: boolean }
      guest_claim_proof_begin: {
        Args: { _token_hash: string; _uid: string }
        Returns: Json
      }
      guest_claim_proof_send_failed: {
        Args: { _proof: string }
        Returns: boolean
      }
      guest_claim_resolve: { Args: { _token_hash: string }; Returns: string }
      guest_claim_send_failed: {
        Args: { _send: string; _token_hash: string }
        Returns: boolean
      }
      guest_claim_session_allowed: {
        Args: { _token_hash: string; _uid: string }
        Returns: string
      }
      guest_claim_state: {
        Args: {
          _g: Omit<
            Database["public"]["Tables"]["guest_supports"]["Row"],
            Database["public"]["Tables"]["guest_supports"]["ComputedFields"]
          >
          _t: Omit<
            Database["public"]["Tables"]["guest_claim_tokens"]["Row"],
            Database["public"]["Tables"]["guest_claim_tokens"]["ComputedFields"]
          >
        }
        Returns: string
      }
      guest_claim_target: { Args: { _token_hash: string }; Returns: Json }
      guest_cross_proof_live: {
        Args: { _guest: string; _uid: string }
        Returns: boolean
      }
      guest_email_hint: { Args: { _email: string }; Returns: string }
      guest_enqueue_guest_reminders: {
        Args: { _limit?: number }
        Returns: Json
      }
      guest_enqueue_monthly_reminders: {
        Args: { _limit?: number }
        Returns: number
      }
      guest_enqueue_reminders: { Args: { _limit?: number }; Returns: number }
      guest_event_route: {
        Args: { _guest: string; _payment_ref?: string }
        Returns: string
      }
      guest_extra_charge: {
        Args: {
          _amount: number
          _at: string
          _currency: string
          _guest: string
          _provider: string
          _ref: string
          _subscription_id: string
        }
        Returns: Json
      }
      guest_gift_dedication_set: {
        Args: { _guest: string; _relation: string }
        Returns: Json
      }
      guest_link_started_account: { Args: { _guest: string }; Returns: boolean }
      guest_mail_cap: { Args: Record<PropertyKey, never>; Returns: number }
      guest_mail_stop: { Args: { _token_hash: string }; Returns: boolean }
      guest_mail_stop_token: {
        Args: { _notification: string; _token_hash: string }
        Returns: boolean
      }
      guest_plain_account: { Args: { _uid: string }; Returns: boolean }
      guest_receipt_mail_token: {
        Args: { _notification: string; _token_hash: string }
        Returns: boolean
      }
      guest_release_lapsed_resumes: {
        Args: { _limit?: number }
        Returns: number
      }
      guest_sponsorship_continues: {
        Args: { _sponsorship: string }
        Returns: boolean
      }
      guest_stale_claim_users: {
        Args: { _limit?: number; _older_than?: string }
        Returns: string[]
      }
      guest_subscription_event: {
        Args: {
          _at?: string
          _effective?: string
          _guest: string
          _state: string
          _subscription_id?: string
        }
        Returns: Json
      }
      guest_subscription_stops_due: {
        Args: { _limit?: number }
        Returns: {
          guest_support_id: string
          provider: string
          provider_subscription_id: string
        }[]
      }
      guest_support_link: {
        Args: { _channel: string; _guest: string; _uid: string }
        Returns: string
      }
      guest_support_lock: { Args: { _guest: string }; Returns: undefined }
      has_orphan_scope: {
        Args: { _orphan: string; _scope: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hit_rate_limit: {
        Args: {
          _bucket: string
          _identity: string
          _limit: number
          _window_seconds: number
        }
        Returns: Json
      }
      hold_unmatched_money: {
        Args: {
          _amount: number
          _at?: string
          _currency: string
          _detail: Json
          _event_id: string
          _kind: string
          _provider: string
          _ref: string
          _refund_id: string
          _sponsorship: string
        }
        Returns: string
      }
      holds_live_circle_role: {
        Args: {
          _orphan: string
          _roles?: Database["public"]["Enums"]["enrollment_role"][]
        }
        Returns: boolean
      }
      import_orphan_record: {
        Args: { _client: string; _payload: Json }
        Returns: Json
      }
      in_orphan_circle: { Args: { _orphan: string }; Returns: boolean }
      intake_country: {
        Args: { _org: string; _requested: string }
        Returns: {
          code: string
          currency: string
          name_ar: string
        }[]
      }
      intake_country_exception_live: {
        Args: { _country: string; _org: string }
        Returns: boolean
      }
      intake_write_details: {
        Args: {
          _org: string
          _orphan: string
          _payload: Json
          _replace_docs: boolean
        }
        Returns: undefined
      }
      integrity_row_hash: {
        Args: {
          _actor: string
          _at: string
          _detail: Json
          _kind: string
          _orphan: string
          _prev: string
          _source: string
        }
        Returns: string
      }
      integrity_verify: { Args: Record<PropertyKey, never>; Returns: Json }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_donor_member: { Args: { _entity: string }; Returns: boolean }
      is_donor_owner: { Args: { _entity: string }; Returns: boolean }
      is_locale_reviewer: { Args: { _locale: string }; Returns: boolean }
      is_protected_admin_email: { Args: { _email: string }; Returns: boolean }
      is_published_orphan_folder: { Args: { _path: string }; Returns: boolean }
      ledger_receipt: {
        Args: {
          _delivered_at: string
          _delivery: string
          _month: string
          _paid: number
          _payment: string
          _sponsorship: string
        }
        Returns: string
      }
      ledger_receipt_v2: {
        Args: {
          _delivered_at: string
          _delivery: string
          _month: string
          _paid: number
          _payment: string
          _refs: string
          _sponsorship: string
        }
        Returns: string
      }
      list_orphan_cards: {
        Args: {
          _age_band?: string
          _building?: boolean
          _country?: string
          _education_stage?: string
          _funding?: string
          _gender?: string
          _group?: string
          _limit?: number
          _offset?: number
          _region?: string
          _search?: string
          _sort?: string
        }
        Returns: Json
      }
      lock_orphan: {
        Args: { _orphan: string; _reason: string; _ref: string }
        Returns: undefined
      }
      log_integrity: {
        Args: {
          _detail?: Json
          _kind: string
          _orphan?: string
          _source?: string
        }
        Returns: undefined
      }
      lookup_payment: { Args: { _ref: string }; Returns: Json }
      mark_charge_pause_result: {
        Args: {
          _action: string
          _error?: string
          _result: string
          _stop: string
        }
        Returns: string
      }
      mark_email_failed: {
        Args: { _error: string; _id: string; _max_attempts?: number }
        Returns: Database["public"]["Enums"]["email_state"]
      }
      mark_email_sent: { Args: { _ids: string[] }; Returns: number }
      mark_email_suppressed: { Args: { _id: string }; Returns: undefined }
      mark_guest_payment: {
        Args: {
          _amount?: number
          _at?: string
          _currency?: string
          _event_id?: string
          _guest: string
          _payment_ref?: string
          _refund_id?: string
          _status: string
        }
        Returns: Json
      }
      mark_guest_payment_base: {
        Args: { _amount?: number; _guest: string; _status: string }
        Returns: Json
      }
      mark_guest_subscription_stop: {
        Args: { _error?: string; _guest: string; _ok: boolean }
        Returns: undefined
      }
      mark_provider_cancel_result: {
        Args: {
          _error?: string
          _ok: boolean
          _sponsorship: string
          _subscription_id?: string
        }
        Returns: undefined
      }
      mark_provider_payment: {
        Args: {
          _amount?: number
          _at?: string
          _checkout_id: string
          _currency?: string
          _event_id?: string
          _payment_ref: string
          _provider: string
          _refund_id?: string
          _sponsorship: string
          _status: string
        }
        Returns: Json
      }
      mask_email: { Args: { _e: string }; Returns: string }
      mfa_refusal: {
        Args: { _action: string; _detail: Json; _orphan: string }
        Returns: Json
      }
      mirror_apply: {
        Args: {
          _client: string
          _cursor_at?: string
          _cursor_ref?: string
          _deleted?: string[]
          _entity: string
          _records: Json
        }
        Returns: Json
      }
      mirror_log_batch: {
        Args: {
          _client: string
          _deleted: number
          _entity: string
          _payload_hash: string
          _records: number
        }
        Returns: string
      }
      mirror_mark_reconciled: { Args: { _client: string }; Returns: undefined }
      mirror_reconcile: {
        Args: { _client: string; _entity: string; _refs: string[] }
        Returns: Json
      }
      moderate_sponsor_message: {
        Args: { _approve: boolean; _sponsorship: string }
        Returns: undefined
      }
      money_issue_events: {
        Args: {
          _m: Omit<
            Database["public"]["Tables"]["money_issues"]["Row"],
            Database["public"]["Tables"]["money_issues"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      money_scale: { Args: { _currency: string }; Returns: number }
      month_payment_refs: {
        Args: { _month: string; _sponsorship: string }
        Returns: string
      }
      month_payments: {
        Args: { _month: string; _sponsorship: string }
        Returns: Json
      }
      my_access_requests: { Args: Record<PropertyKey, never>; Returns: Json }
      my_care_org_kyc: { Args: Record<PropertyKey, never>; Returns: Json }
      my_child_updates: { Args: { _orphan: string }; Returns: Json }
      my_comm_prefs: { Args: Record<PropertyKey, never>; Returns: Json }
      my_country_access: { Args: Record<PropertyKey, never>; Returns: Json }
      my_donor_invitations: { Args: Record<PropertyKey, never>; Returns: Json }
      my_fund_allocations: { Args: Record<PropertyKey, never>; Returns: Json }
      my_gift_dedications: { Args: Record<PropertyKey, never>; Returns: Json }
      my_giving_state: { Args: Record<PropertyKey, never>; Returns: Json }
      my_journey_feed: { Args: { _limit?: number }; Returns: Json }
      my_mfa_requirement: { Args: Record<PropertyKey, never>; Returns: Json }
      my_monthly_digest: { Args: Record<PropertyKey, never>; Returns: Json }
      my_notification_prefs: { Args: Record<PropertyKey, never>; Returns: Json }
      my_office_report_months: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          month: string
          name_ar: string
          name_local: string
        }[]
      }
      my_orphan_scopes: { Args: { _orphan: string }; Returns: string[] }
      my_payer_country: { Args: Record<PropertyKey, never>; Returns: string }
      my_pledges: { Args: Record<PropertyKey, never>; Returns: Json }
      my_review_locales: { Args: Record<PropertyKey, never>; Returns: Json }
      my_sponsor_preferences: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_sponsorship_exit_reason: {
        Args: { _sponsorship: string }
        Returns: string
      }
      my_supervised_enrollments: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_supervisor_profile: { Args: Record<PropertyKey, never>; Returns: Json }
      my_supervisor_today: { Args: Record<PropertyKey, never>; Returns: Json }
      my_workspaces: { Args: Record<PropertyKey, never>; Returns: Json }
      next_invoice_no: { Args: { _at: string }; Returns: string }
      next_orphan_code: { Args: Record<PropertyKey, never>; Returns: string }
      no_more_charges: {
        Args: { _say: string; _sponsorship: string }
        Returns: string
      }
      notice_amount: {
        Args: { _amount: number; _currency: string }
        Returns: string
      }
      notice_month: { Args: { _day: string }; Returns: string }
      notification_protected: { Args: { _entity: string }; Returns: boolean }
      notification_recipients: {
        Args: { _ids: string[] }
        Returns: {
          email: string
          id: string
        }[]
      }
      notify: {
        Args: {
          _body?: string
          _entity?: string
          _entity_id?: string
          _kind: Database["public"]["Enums"]["notification_kind"]
          _link?: string
          _title: string
          _user: string
        }
        Returns: string
      }
      notify_sponsorship_watchers: {
        Args: { _body: string; _sponsorship: string; _title: string }
        Returns: undefined
      }
      office_dashboard: { Args: { _office: string }; Returns: Json }
      office_open_pledges: { Args: { _office: string }; Returns: Json }
      office_permission: {
        Args: { _need?: string; _office: string }
        Returns: boolean
      }
      ops_health: { Args: Record<PropertyKey, never>; Returns: Json }
      ops_job_record: {
        Args: { _job: string; _ok: boolean }
        Returns: undefined
      }
      ops_record_run: { Args: Record<PropertyKey, never>; Returns: Json }
      org_batch_received: {
        Args: {
          _amount: number
          _batch: string
          _currency: string
          _received_on: string
        }
        Returns: Json
      }
      org_incoming_pledges: { Args: { _org: string }; Returns: Json }
      org_mark_handover: {
        Args: {
          _amount: number
          _currency: string
          _disbursement: string
          _handed_on: string
          _problem?: string
          _slip_path: string
        }
        Returns: Json
      }
      org_orphans: { Args: Record<PropertyKey, never>; Returns: Json }
      org_slip_upload_path: {
        Args: { _disbursement: string; _name: string }
        Returns: Json
      }
      org_transfer_batches: { Args: Record<PropertyKey, never>; Returns: Json }
      org_transfer_screen: { Args: Record<PropertyKey, never>; Returns: Json }
      orphan_currency_locked: { Args: { _orphan: string }; Returns: boolean }
      orphan_enrollments: { Args: { _orphan: string }; Returns: Json }
      orphan_filter_options: { Args: Record<PropertyKey, never>; Returns: Json }
      orphan_frozen: { Args: { _orphan: string }; Returns: boolean }
      orphan_funding_state: { Args: { _orphan: string }; Returns: Json }
      orphan_group: { Args: { _orphan: string }; Returns: Json }
      orphan_in_my_org: {
        Args: { _org: string; _orphan: string }
        Returns: boolean
      }
      orphan_is_locked: { Args: { _orphan: string }; Returns: boolean }
      orphan_journey: { Args: { _orphan: string }; Returns: Json }
      orphan_messages: { Args: { _orphan: string }; Returns: Json }
      orphan_missing_publication_docs: {
        Args: { _orphan: string }
        Returns: string[]
      }
      orphan_object_is_frozen: {
        Args: { _bucket: string; _name: string }
        Returns: boolean
      }
      orphan_profile: { Args: { _orphan: string }; Returns: Json }
      orphan_profile_completeness: { Args: { _orphan: string }; Returns: Json }
      orphan_program_plan: { Args: { _orphan: string }; Returns: Json }
      orphan_progress_reports: { Args: { _orphan: string }; Returns: Json }
      orphan_qualification: { Args: { _orphan: string }; Returns: Json }
      orphan_reports: { Args: { _orphan: string }; Returns: Json }
      orphan_sponsor_ids: { Args: { _orphan: string }; Returns: string[] }
      orphan_traits: { Args: { _orphan: string }; Returns: Json }
      orphan_trust: { Args: { _orphan: string }; Returns: Json }
      orphan_verification: { Args: { _orphan: string }; Returns: Json }
      orphan_view: { Args: { _orphan: string }; Returns: Json }
      orphan_view_core: { Args: { _orphan: string }; Returns: Json }
      owns_org: { Args: { _org_id: string }; Returns: boolean }
      owns_org_folder: { Args: { _path: string }; Returns: boolean }
      owns_sponsorship: { Args: { _sponsorship: string }; Returns: boolean }
      payload_without_payer: { Args: { _v: Json }; Returns: Json }
      payment_admin_guard: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      payment_audit: {
        Args: { _action: string; _detail: Json; _set: string }
        Returns: undefined
      }
      payment_currency_ok: {
        Args: { _cc: string; _cur: string; _orphan?: string; _payer: string }
        Returns: boolean
      }
      payment_event_replayed: {
        Args: {
          _amount?: number
          _currency?: string
          _error?: string
          _event: string
          _payment_ref?: string
        }
        Returns: undefined
      }
      payment_events_forget: { Args: { _from?: string }; Returns: number }
      payment_events_waiting: { Args: { _limit?: number }; Returns: Json }
      payment_hold_state: { Args: Record<PropertyKey, never>; Returns: Json }
      payment_places: {
        Args: {
          _before?: string
          _country?: string
          _org?: string
          _sponsorships?: string[]
          _unsent?: boolean
        }
        Returns: {
          batch_id: string
          came_back: boolean
          correction: number
          country_code: string
          currency: string
          disputed: number
          draft: number
          fee: number
          free: number
          fund_state: string
          handed: number
          hold: string
          hold_note: string
          in_batch: number
          in_fund: number
          kept: boolean
          kind: string
          lost: number
          month: string
          org_id: string
          orphan_id: string
          outside: boolean
          paid: number
          paid_on: string
          place: string
          promised: number
          reason: string
          received: number
          refunded: number
          returned_short: number
          road: string
          sent: number
          setting_id: string
          settled_fee: number
          settlement_id: string
          source_id: string
          sponsorship_id: string
          state: string
          to_send: number
          unbatched_days: number
          undecided: boolean
          waiting: number
        }[]
      }
      payment_route_currency_ok: {
        Args: { _cur: string; _payer: string }
        Returns: boolean
      }
      payment_routes_json: {
        Args: { _live_only: boolean; _scope: string; _set: string }
        Returns: Json
      }
      payment_set_touch: { Args: { _set: string }; Returns: undefined }
      payment_stopped_providers: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      payment_transfer: {
        Args: { _guest: string; _payment: string }
        Returns: {
          delivered_on: string
          handed_amount: number
          handed_currency: string
          sent_on: string
          state: string
        }[]
      }
      photo_url_is_platform: {
        Args: { _orphan: string; _url: string }
        Returns: boolean
      }
      pilot_country_ready: { Args: { _country: string }; Returns: boolean }
      platform_hold_set: {
        Args: { _hold: string; _on: boolean; _reason: string }
        Returns: undefined
      }
      platform_hold_value: { Args: { _hold: string }; Returns: boolean }
      pledge_in_office: {
        Args: { _office: string; _pledge: string }
        Returns: boolean
      }
      pledge_paid_undelivered: { Args: { _pledge: string }; Returns: boolean }
      pledge_refunded: { Args: { _pledge: string }; Returns: number }
      post_access_message: {
        Args: { _body: string; _request: string }
        Returns: Json
      }
      profile_section_fields: {
        Args: { _s: Database["public"]["Enums"]["profile_section"] }
        Returns: string[]
      }
      profile_section_is_sensitive: {
        Args: { _s: Database["public"]["Enums"]["profile_section"] }
        Returns: boolean
      }
      program_curriculum: { Args: { _program: string }; Returns: Json }
      protected_admin_override: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      provider_cancellations_due: {
        Args: { _limit?: number }
        Returns: {
          attempts: number
          mode: string
          provider: string
          provider_subscription_id: string
          sponsorship_id: string
        }[]
      }
      provider_event_target: {
        Args: {
          _payment_alias?: string
          _payment_ref: string
          _provider: string
          _subscription_id: string
        }
        Returns: Json
      }
      provider_moment: { Args: { _v: Json }; Returns: string }
      provider_owed_from: {
        Args: { _at: string; _end: string; _start: string }
        Returns: string
      }
      provider_payment_ref: {
        Args: {
          _alias: string
          _period?: string
          _provider: string
          _ref: string
        }
        Returns: string
      }
      prune_intake_documents: {
        Args: { _keep: string[]; _org: string; _orphan: string }
        Returns: number
      }
      prune_rate_limits: { Args: Record<PropertyKey, never>; Returns: number }
      public_checkout_options: { Args: { _country: string }; Returns: Json }
      public_contact_submit: {
        Args: {
          _body: string
          _category: string
          _consent_version?: number
          _country: string
          _email: string
          _ip_hash: string
          _locale: string
          _subject: string
        }
        Returns: Json
      }
      public_edit_fields: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      public_focus_countries: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      public_fund_offices: { Args: { _country: string }; Returns: Json }
      public_fx_quote: { Args: { _from: string; _to: string }; Returns: Json }
      public_guest_receipt: {
        Args: { _guest: string; _token_hash: string }
        Returns: Json
      }
      public_guest_receipt_base: {
        Args: { _guest: string; _token_hash: string }
        Returns: Json
      }
      public_guest_receipt_monthly: {
        Args: { _guest: string; _token_hash: string }
        Returns: Json
      }
      public_offices_map: { Args: Record<PropertyKey, never>; Returns: Json }
      public_operating_links: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      public_platform_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      public_sponsorship_amount: { Args: { _country: string }; Returns: Json }
      public_ui_locales: { Args: Record<PropertyKey, never>; Returns: Json }
      public_verification: { Args: { _orphan: string }; Returns: Json }
      published_regions: { Args: Record<PropertyKey, never>; Returns: Json }
      published_ui_messages: { Args: { _locale: string }; Returns: Json }
      record_enrollment_consent: {
        Args: { _document: string; _role_id: string }
        Returns: undefined
      }
      record_guest_payment: {
        Args: {
          _amount: number
          _checkout_id: string
          _currency: string
          _customer_id: string
          _email: string
          _guest: string
          _paid_at?: string
          _payment_ref: string
          _provider: string
          _subscription_id: string
        }
        Returns: Json
      }
      record_guest_payment_base: {
        Args: {
          _amount: number
          _checkout_id: string
          _currency: string
          _customer_id: string
          _email: string
          _guest: string
          _paid_at?: string
          _payment_ref: string
          _provider: string
          _subscription_id: string
        }
        Returns: Json
      }
      record_photo_consent: {
        Args: {
          _document?: string
          _orphan: string
          _photo_url?: string
          _state: string
        }
        Returns: undefined
      }
      record_pledge_delivery: {
        Args: {
          _note?: string
          _office: string
          _pledge: string
          _proof_path?: string
          _stage: string
        }
        Returns: undefined
      }
      record_provider_charge: {
        Args: {
          _amount: number
          _checkout_id: string
          _currency: string
          _event_id: string
          _paid_at: string
          _payer_amount?: number
          _payer_currency?: string
          _payment_ref: string
          _period?: string
          _provider: string
          _sponsorship: string
          _subscription_id: string
        }
        Returns: Json
      }
      record_provider_failure: {
        Args: {
          _amount: number
          _at?: string
          _checkout_id: string
          _currency: string
          _event_id: string
          _payment_ref: string
          _period?: string
          _provider: string
          _reason: string
          _sponsorship: string
          _subscription_id?: string
        }
        Returns: Json
      }
      record_provider_subscription_state: {
        Args: {
          _at?: string
          _effective?: string
          _sponsorship: string
          _state: string
          _subscription_id: string
        }
        Returns: Json
      }
      record_trait_assessment: {
        Args: {
          _enrollment: string
          _note?: string
          _phase?: string
          _scores: Json
        }
        Returns: Json
      }
      record_unit_progress: {
        Args: {
          _enrollment: string
          _evidence?: string
          _note?: string
          _status: string
          _unit: string
        }
        Returns: Json
      }
      refund_being_recorded: {
        Args: { _sponsorship: string }
        Returns: boolean
      }
      refund_due_follow: { Args: { _ids?: string[] }; Returns: undefined }
      refund_due_open: {
        Args: {
          _kind: string
          _mistake?: boolean
          _source: string
          _sponsorship: string
        }
        Returns: undefined
      }
      refund_due_sync: { Args: { _source: string }; Returns: undefined }
      refund_due_sync_all: { Args: Record<PropertyKey, never>; Returns: number }
      refund_part_returned: { Args: { _sponsorship: string }; Returns: boolean }
      refund_promised_by_me: {
        Args: { _sponsorship: string }
        Returns: boolean
      }
      refund_ways: {
        Args: { _exclusion?: string }
        Returns: {
          id: string
          way: string
        }[]
      }
      refused_charge_kinds: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      register_care_organization: { Args: { _payload: Json }; Returns: Json }
      register_donor_entity: {
        Args: { _country?: string; _name: string; _type?: string }
        Returns: string
      }
      remove_care_org_document: { Args: { _doc: string }; Returns: undefined }
      request_channel: { Args: Record<PropertyKey, never>; Returns: string }
      request_is_client: { Args: Record<PropertyKey, never>; Returns: boolean }
      request_is_service: { Args: Record<PropertyKey, never>; Returns: boolean }
      request_orphan_access:
        | { Args: { _orphan: string; _reason: string }; Returns: Json }
        | {
            Args: { _orphan: string; _package: string; _reason: string }
            Returns: Json
          }
      resolve_country_code: { Args: { _text: string }; Returns: string }
      respond_donor_invitation: {
        Args: { _accept: boolean; _entity: string }
        Returns: undefined
      }
      retention_purge: { Args: Record<PropertyKey, never>; Returns: Json }
      review_organization: {
        Args: { _decision: string; _id: string; _reason?: string }
        Returns: undefined
      }
      review_orphan: {
        Args: {
          _code?: Database["public"]["Enums"]["rejection_code"]
          _decision: string
          _id: string
          _reason?: string
        }
        Returns: undefined
      }
      review_orphan_edit: {
        Args: { _decision: string; _note?: string; _orphan: string }
        Returns: Json
      }
      review_progress_report: {
        Args: { _decision: string; _id: string; _note?: string }
        Returns: undefined
      }
      revoke_api_client: { Args: { _client: string }; Returns: Json }
      revoke_orphan_access: {
        Args: { _note?: string; _request: string }
        Returns: Json
      }
      revoke_supervisor: {
        Args: { _note?: string; _user: string }
        Returns: Json
      }
      safeguarding_alert: { Args: { _again?: string }; Returns: number }
      safeguarding_officer_apply: {
        Args: { _grant: boolean; _reason: string; _user: string }
        Returns: undefined
      }
      safeguarding_officer_notice: {
        Args: { _body: string; _title: string; _to: string[] }
        Returns: undefined
      }
      safeguarding_officers_active: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      safeguarding_overdue_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      safeguarding_ref: { Args: { _ticket: string }; Returns: string }
      safeguarding_report_ticket: {
        Args: {
          _at: string
          _child_ref: string
          _concern: string
          _reporter: string
          _reporter_contact: string
          _reporter_name: string
          _wave?: boolean
        }
        Returns: string
      }
      safeguarding_ticket_open: {
        Args: {
          _at?: string
          _body: string
          _contact?: string
          _country?: string
          _subject: string
        }
        Returns: string
      }
      save_office_report: {
        Args: {
          _attachments?: string[]
          _body: string
          _consent?: boolean
          _id?: string
          _metrics?: Json
          _office: string
          _period_end?: string
          _period_start?: string
          _status?: string
          _title: string
        }
        Returns: string
      }
      save_orphan_draft: { Args: { _payload: Json }; Returns: Json }
      save_orphan_profile_section: {
        Args: {
          _data?: Json
          _note?: string
          _orphan: string
          _section: string
        }
        Returns: Json
      }
      save_sponsor_preferences: {
        Args: { _budget?: number; _region?: string }
        Returns: Json
      }
      second_subscription_raise: {
        Args: {
          _amount: number
          _at: string
          _currency: string
          _provider: string
          _sponsorship: string
          _subscription_id: string
        }
        Returns: undefined
      }
      security_event: {
        Args: { _detail?: Json; _kind: string; _orphan?: string }
        Returns: undefined
      }
      security_events_recent: { Args: { _threshold?: number }; Returns: Json }
      send_due_exit_followups: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      server_checkout_options: {
        Args: { _country: string; _env: string }
        Returns: Json
      }
      session_proved_email: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      session_strong: { Args: Record<PropertyKey, never>; Returns: boolean }
      set_enrollment_stage: {
        Args: { _enrollment: string; _stage: string }
        Returns: Database["public"]["Enums"]["qualification_stage"]
      }
      set_my_comm_prefs: {
        Args: { _grant: boolean; _purpose: string; _text_version?: number }
        Returns: Json
      }
      set_my_gift_dedication: {
        Args: { _id: string; _relation?: string; _source: string }
        Returns: Json
      }
      set_my_payer_country: { Args: { _code: string }; Returns: string }
      set_my_pledge_fund_level: {
        Args: { _level: string; _office?: string; _pledge: string }
        Returns: Json
      }
      set_notification_prefs: {
        Args: { _email_enabled: boolean; _muted_kinds: string[] }
        Returns: Json
      }
      set_pledge_entity: {
        Args: { _entity: string; _pledge: string }
        Returns: undefined
      }
      source_checklist: { Args: { _key: string }; Returns: Json }
      sponsor_access_grace: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      sponsor_cancel_sponsorship: {
        Args: { _note?: string; _reason?: string; _sponsorship: string }
        Returns: Json
      }
      sponsor_change_amount: {
        Args: { _amount: number; _sponsorship: string }
        Returns: Json
      }
      sponsor_given: {
        Args: { _since?: string; _sponsor?: string }
        Returns: {
          amount: number
          currency: string
          sponsor_id: string
        }[]
      }
      sponsor_messages_for_review: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      sponsor_pause_sponsorship: {
        Args: { _months: number; _sponsorship: string }
        Returns: Json
      }
      sponsor_qualification: { Args: { _orphan: string }; Returns: Json }
      sponsor_resume_sponsorship: {
        Args: { _sponsorship: string }
        Returns: Json
      }
      sponsors_orphan: { Args: { _orphan_id: string }; Returns: boolean }
      sponsorship_amount_check: {
        Args: { _amount: number; _country: string; _currency: string }
        Returns: string
      }
      sponsorship_amount_email: { Args: { _uid: string }; Returns: string }
      sponsorship_amount_guard: {
        Args: { _write: boolean }
        Returns: undefined
      }
      sponsorship_amount_log: {
        Args: { _action: string; _detail: Json; _id: string }
        Returns: undefined
      }
      sponsorship_amounts_live: { Args: { _scope: string }; Returns: Json }
      sponsorship_balance: {
        Args: Record<PropertyKey, never>
        Returns: {
          allocated: number
          allocated_draft: number
          came_back: number
          currency: string
          disputed: number
          fees: number
          received: number
          refunded: number
          sent: number
          undisbursed: number
          unsettled: number
        }[]
      }
      sponsorship_billing_backfill: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sponsorship_charge_stopped: {
        Args: { _sponsorship: string }
        Returns: boolean
      }
      sponsorship_child_name: {
        Args: { _sponsorship: string }
        Returns: string
      }
      sponsorship_credit_note_no: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      sponsorship_ended_at: {
        Args: {
          _at: string
          _s: Omit<
            Database["public"]["Tables"]["sponsorships"]["Row"],
            Database["public"]["Tables"]["sponsorships"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      sponsorship_file_code: { Args: { _sponsorship: string }; Returns: string }
      sponsorship_held_since: {
        Args: { _sponsorship: string }
        Returns: string
      }
      sponsorship_known_at: { Args: { _sponsorship: string }; Returns: string }
      sponsorship_ledger: { Args: { _sponsorship: string }; Returns: Json }
      sponsorship_lock: {
        Args: { _sponsorship: string }
        Returns: {
          amount: number
          cancel_effective_at: string | null
          cancel_note: string | null
          cancel_reason: string | null
          cancel_requested_at: string | null
          charge_amount: number | null
          charge_currency: string | null
          created_at: string
          currency: string
          end_reason: string | null
          ended_at: string | null
          enrollment_id: string | null
          exceeds_gap: boolean
          excess_at_creation: number | null
          fx_as_of: string | null
          fx_pair: string | null
          fx_rate: number | null
          fx_source: string | null
          id: string
          is_anonymous: boolean
          message: string | null
          message_reviewed_at: string | null
          message_status: string
          next_charge_at: string | null
          orphan_id: string
          paused_until: string | null
          provider: string | null
          provider_cancel_attempts: number
          provider_cancel_error: string | null
          provider_cancel_mode: string | null
          provider_cancel_state: string | null
          provider_subscription_id: string | null
          sponsor_id: string
          started_at: string | null
          status: Database["public"]["Enums"]["sponsorship_status"]
          status_changed_at: string | null
          type: Database["public"]["Enums"]["sponsorship_type"]
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "sponsorships"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      sponsorship_money_held: {
        Args: { _sponsorship: string }
        Returns: boolean
      }
      sponsorship_month_transfer: {
        Args: { _month: string; _sponsorship: string }
        Returns: {
          delivered_at: string
          status: string
        }[]
      }
      sponsorship_next_charge: {
        Args: { _sponsorship: string }
        Returns: string
      }
      sponsorship_owed: {
        Args: Record<PropertyKey, never>
        Returns: {
          children: number
          currency: string
          fees: number
          lost: number
          outside: number
          promised: number
          refunds: number
        }[]
      }
      sponsorship_paid_after: {
        Args: { _at: string; _sponsorship: string }
        Returns: boolean
      }
      sponsorship_paid_months: {
        Args: { _sponsorship: string }
        Returns: string[]
      }
      sponsorship_paid_through: {
        Args: { _sponsorship: string }
        Returns: string
      }
      sponsorship_pay_options: { Args: { _orphan: string }; Returns: Json }
      sponsorship_period_month: {
        Args: { _last_paid: string; _period: string; _sponsorship: string }
        Returns: string
      }
      sponsorship_runs: { Args: { _sponsorship: string }; Returns: boolean }
      sponsorship_stop_live: {
        Args: { _sponsorship: string }
        Returns: boolean
      }
      sponsorship_unsent: {
        Args: { _sponsorship: string }
        Returns: {
          amount: number
          currency: string
          in_open_batch: boolean
          kind: string
          month: string
          promised: boolean
          source_id: string
          undecided: boolean
        }[]
      }
      sponsorships_unsent: {
        Args: { _ids: string[] }
        Returns: {
          amount: number
          currency: string
          in_open_batch: boolean
          kind: string
          month: string
          promised: boolean
          source_id: string
          sponsorship_id: string
          undecided: boolean
        }[]
      }
      sso_claim_jti: {
        Args: { _expires: string; _jti: string }
        Returns: boolean
      }
      sso_disabled: { Args: Record<PropertyKey, never>; Returns: boolean }
      sso_handoff_put: {
        Args: { _hash: string; _nonce: string }
        Returns: undefined
      }
      sso_handoff_take: { Args: { _nonce: string }; Returns: string }
      sso_log_failure: { Args: { _reason: string }; Returns: undefined }
      sso_resolve: {
        Args: { _email: string; _provider: string; _subject: string }
        Returns: Json
      }
      staff_mfa_grace_end: { Args: Record<PropertyKey, never>; Returns: string }
      staff_mfa_ok: {
        Args: { _grace: string; _role: string }
        Returns: boolean
      }
      stage_order: {
        Args: { _s: Database["public"]["Enums"]["qualification_stage"] }
        Returns: number
      }
      start_orphan_draft: { Args: { _org_id: string }; Returns: Json }
      submit_progress_report: { Args: { _payload: Json }; Returns: Json }
      submit_safeguarding_report: {
        Args: {
          _child_ref: string
          _concern: string
          _ip_hash: string
          _reporter: string
          _reporter_contact: string
          _reporter_name: string
        }
        Returns: string
      }
      suggest_orphans_for_amount: {
        Args: { _amount: number; _exclude?: string; _limit?: number }
        Returns: {
          code: string
          country: string
          currency: string
          display_name: string
          education_stage: string
          funded_monthly: number
          gap: number
          id: string
          monthly_need: number
          region: string
        }[]
      }
      suggest_orphans_for_sponsor: {
        Args: { _budget?: number; _limit?: number; _region?: string }
        Returns: {
          age_band: Database["public"]["Enums"]["age_band"]
          building: boolean
          code: string
          completes: boolean
          country: string
          created_at: string
          currency: string
          display_name: string
          education_stage: string
          funded_monthly: number
          gap: number
          gender: string
          id: string
          in_region: boolean
          monthly_need: number
          org_id: string
          region: string
          status: Database["public"]["Enums"]["orphan_status"]
          waiting_days: number
        }[]
      }
      supervisor_independence_threshold: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      support_catalog: { Args: { _country?: string }; Returns: Json }
      sweep_email_outbox: { Args: Record<PropertyKey, never>; Returns: number }
      system_health: { Args: Record<PropertyKey, never>; Returns: Json }
      target_country_code: {
        Args: { _group: string; _org: string; _orphan: string }
        Returns: string
      }
      touch_api_client: {
        Args: { _client: string; _imported?: boolean }
        Returns: undefined
      }
      trait_model: { Args: { _source?: string }; Returns: Json }
      transfer_active_setting: {
        Args: { _country: string; _org: string }
        Returns: string
      }
      transfer_actor_ok: {
        Args: { _setting: string; _step: string }
        Returns: boolean
      }
      transfer_bank_money_ok: {
        Args: { _amount: number; _currency: string }
        Returns: boolean
      }
      transfer_batch_authorise: {
        Args: { _batch: string; _hash: string }
        Returns: Json
      }
      transfer_batch_balance: {
        Args: { _batch: string }
        Returns: {
          before_gap: number
          leftover: number
          open_rows: number
          remainder: number
          settled: boolean
          undistributed: number
          waiting: number
        }[]
      }
      transfer_batch_cancel: {
        Args: { _batch: string; _reason: string }
        Returns: Json
      }
      transfer_batch_changed: { Args: { _batch: string }; Returns: number }
      transfer_batch_dues: {
        Args: { _batch: string }
        Returns: {
          due: number
          id: string
          share: number
        }[]
      }
      transfer_batch_get: { Args: { _batch: string }; Returns: Json }
      transfer_batch_lock: {
        Args: { _batch: string }
        Returns: {
          authorised_at: string | null
          authorised_by: string | null
          bank_amount: number | null
          bank_ref: string | null
          batch_no: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          closed_at: string | null
          country_code: string
          created_at: string
          currency: string
          editors: string[]
          fee_total: number | null
          id: string
          lines_hash: string | null
          month: string
          org_id: string
          prepared_by: string
          received_amount: number | null
          received_at: string | null
          received_by: string | null
          received_currency: string | null
          received_fx: number | null
          received_fx_id: string | null
          received_fx_on: string | null
          received_ok_at: string | null
          received_ok_by: string | null
          received_ok_reason: string | null
          received_on: string | null
          recorded_at: string | null
          setting_id: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          total: number | null
          transferred_on: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transfer_batches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      transfer_batch_log: { Args: { _batch: string }; Returns: Json }
      transfer_batch_not_sent: {
        Args: { _batch: string; _reason: string }
        Returns: Json
      }
      transfer_batch_out: {
        Args: { _batch: string }
        Returns: {
          back: boolean
          gone: number
          id: string
          sent: number
        }[]
      }
      transfer_batch_prepare: {
        Args: {
          _country: string
          _currency: string
          _month: string
          _org: string
        }
        Returns: Json
      }
      transfer_batch_record: {
        Args: {
          _bank_amount: number
          _bank_ref: string
          _batch: string
          _reason?: string
          _transferred_on: string
        }
        Returns: Json
      }
      transfer_batch_return: {
        Args: { _batch: string; _reason: string }
        Returns: Json
      }
      transfer_batch_screen: { Args: { _batch: string }; Returns: Json }
      transfer_batch_submit: {
        Args: { _batch: string; _hash: string }
        Returns: Json
      }
      transfer_batch_visible: { Args: { _batch: string }; Returns: boolean }
      transfer_batches_list: { Args: { _country: string }; Returns: Json }
      transfer_candidates: {
        Args: {
          _country: string
          _currency: string
          _ignore_batch?: string
          _month: string
          _org: string
        }
        Returns: {
          currency: string
          fee: number
          hold: string
          hold_note: string
          kind: string
          month: string
          org_id: string
          orphan_id: string
          outside: boolean
          paid: number
          refunded: number
          resent: boolean
          sent_amount: number
          settlement_id: string
          source_id: string
          sponsorship_id: string
          verdict: string
        }[]
      }
      transfer_charge_stop_days: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      transfer_charge_stop_tick: { Args: { _limit?: number }; Returns: Json }
      transfer_claims: {
        Args: {
          _batch: string
          _dues: number[]
          _ids: string[]
          _open?: boolean
        }
        Returns: number
      }
      transfer_close_check: { Args: { _batch: string }; Returns: boolean }
      transfer_confirm_delivery: {
        Args: { _disbursement: string; _note?: string }
        Returns: Json
      }
      transfer_confirmer_code: {
        Args: { _batch: string; _disbursement: string }
        Returns: string
      }
      transfer_corrections: {
        Args: { _batch: string }
        Returns: {
          amount: number
          line_id: string
          line_no: number
        }[]
      }
      transfer_country_member: { Args: { _country: string }; Returns: boolean }
      transfer_country_open: { Args: { _country: string }; Returns: boolean }
      transfer_effective_total: { Args: { _batch: string }; Returns: number }
      transfer_family_wait: {
        Args: { _disbursement: string; _reason: string }
        Returns: Json
      }
      transfer_first_authorised: {
        Args: { _batch: string; _by?: string }
        Returns: string
      }
      transfer_fx_tolerance: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      transfer_had_hand: {
        Args: { _batch: string; _who: string }
        Returns: boolean
      }
      transfer_has_officer: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      transfer_hold_label: {
        Args: { _officer: boolean; _reason: string }
        Returns: string
      }
      transfer_lift_blocked: {
        Args: { _reason: string; _source: string }
        Returns: string
      }
      transfer_lines_hash: { Args: { _batch: string }; Returns: string }
      transfer_lock_lines: { Args: { _batch: string }; Returns: undefined }
      transfer_lock_sources: {
        Args: { _guests: string[]; _payments: string[] }
        Returns: undefined
      }
      transfer_log: {
        Args: {
          _action: string
          _country: string
          _detail?: Json
          _entity: string
          _entity_id: string
          _reason?: string
        }
        Returns: undefined
      }
      transfer_money_ok: { Args: { _amount: number }; Returns: boolean }
      transfer_moved_has_judge: {
        Args: { _from: string; _org: string }
        Returns: boolean
      }
      transfer_moved_open: {
        Args: { _country: string; _orphan?: string }
        Returns: {
          amount: number
          currency: string
          decided_at: string
          decision: string
          from_org: string
          kind: string
          month: string
          org_id: string
          orphan_id: string
          source_id: string
        }[]
      }
      transfer_my_org_batch: { Args: { _batch: string }; Returns: boolean }
      transfer_need_admin: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      transfer_no: { Args: { _code: string; _more?: Json }; Returns: Json }
      transfer_notes_sweep: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      transfer_org_ok: { Args: { _org: string }; Returns: boolean }
      transfer_owns_org: { Args: { _org: string }; Returns: boolean }
      transfer_people_code: {
        Args: {
          _approvers: string[]
          _confirmers: string[]
          _country: string
          _org: string
          _preparers: string[]
        }
        Returns: string
      }
      transfer_person: { Args: { _uid: string }; Returns: Json }
      transfer_rate_doubt: { Args: { _batch: string }; Returns: string }
      transfer_ready_hash: { Args: { _batch: string }; Returns: string }
      transfer_reason_ok: {
        Args: { _min?: number; _reason: string }
        Returns: boolean
      }
      transfer_received_accept: {
        Args: { _batch: string; _reason: string }
        Returns: Json
      }
      transfer_received_state: { Args: { _batch: string }; Returns: string }
      transfer_recorder_code: { Args: { _batch: string }; Returns: string }
      transfer_ref_used: { Args: { _ref: string }; Returns: boolean }
      transfer_remainder_propose: {
        Args: {
          _bank_ref: string
          _batch: string
          _reason: string
          _returned_on: string
        }
        Returns: Json
      }
      transfer_return_code: {
        Args: {
          _b: Omit<
            Database["public"]["Tables"]["transfer_batches"]["Row"],
            Database["public"]["Tables"]["transfer_batches"]["ComputedFields"]
          >
          _bank_ref: string
          _reason: string
          _returned_on: string
        }
        Returns: string
      }
      transfer_return_decide: {
        Args: { _confirm: boolean; _reason: string; _return: string }
        Returns: Json
      }
      transfer_return_propose: {
        Args: {
          _amount: number
          _bank_ref: string
          _disbursement: string
          _reason: string
          _returned_on: string
        }
        Returns: Json
      }
      transfer_row_due: { Args: { _disbursement: string }; Returns: number }
      transfer_row_lock: {
        Args: { _disbursement: string }
        Returns: {
          amount: number
          announced_at: string | null
          batch_id: string
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          currency: string
          delivered_at: string | null
          delivery_note: string | null
          delivery_proof_etag: string | null
          delivery_proof_object: string | null
          delivery_proof_path: string | null
          guest_support_id: string | null
          handed_amount: number | null
          handed_at: string | null
          handed_by: string | null
          handed_currency: string | null
          handed_on: string | null
          handover_problem: string | null
          id: string
          note: string | null
          org_id: string | null
          orphan_id: string | null
          payment_id: string | null
          period_end: string | null
          period_start: string | null
          problem_at: string | null
          proof_url: string | null
          reference: string | null
          returned_on: string | null
          returned_ref: string | null
          slip_etag: string | null
          slip_object: string | null
          slip_path: string | null
          slip_refused_reason: string | null
          sponsorship_id: string
          status: string
          transferred_on: string
          waiting_at: string | null
          waiting_by: string | null
          waiting_reason: string | null
        }
        SetofOptions: {
          from: "*"
          to: "disbursements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      transfer_row_missing: { Args: { _disbursement: string }; Returns: number }
      transfer_row_room: { Args: { _disbursement: string }; Returns: number }
      transfer_setting_code: {
        Args: {
          _approvers: string[]
          _bank_account_ref: string
          _confirmers: string[]
          _country: string
          _fee_policy: string
          _org: string
          _preparers: string[]
          _start_month: string
          _unbatched_days: number
        }
        Returns: string
      }
      transfer_settlement_import: {
        Args: { _dry?: boolean; _file_hash: string; _rows: Json }
        Returns: Json
      }
      transfer_shortfall_gap: {
        Args: { _disbursement: string }
        Returns: number
      }
      transfer_shortfall_propose: {
        Args: { _disbursement: string; _reason: string }
        Returns: Json
      }
      transfer_signature: { Args: { _uid: string }; Returns: string }
      transfer_slip_open: { Args: { _disbursement: string }; Returns: Json }
      transfer_slip_refuse: {
        Args: { _disbursement: string; _reason: string }
        Returns: Json
      }
      transfer_slip_seen: { Args: { _disbursement: string }; Returns: boolean }
      transfer_slips_done: { Args: { _paths: string[] }; Returns: number }
      transfer_slips_due: { Args: { _limit?: number }; Returns: Json }
      transfer_source_org: {
        Args: { _guest: string; _payment: string }
        Returns: string
      }
      transfer_sources: {
        Args: { _country?: string; _org?: string; _sponsorship?: string }
        Returns: {
          country_code: string
          currency: string
          kind: string
          month: string
          org_id: string
          orphan_id: string
          paid: number
          paid_on: string
          refunded: number
          source_id: string
          sponsorship_id: string
          state: string
        }[]
      }
      transfer_step_code: {
        Args: { _setting: string; _step: string }
        Returns: string
      }
      transfer_support_open: { Args: { _orphan: string }; Returns: boolean }
      transfer_today: { Args: Record<PropertyKey, never>; Returns: string }
      transfer_took_part: { Args: { _batch: string }; Returns: boolean }
      transfer_turn_code: {
        Args: {
          _b: Omit<
            Database["public"]["Tables"]["transfer_batches"]["Row"],
            Database["public"]["Tables"]["transfer_batches"]["ComputedFields"]
          >
          _step: string
        }
        Returns: string
      }
      transfer_turns: { Args: Record<PropertyKey, never>; Returns: Json }
      transfer_unbatched: {
        Args: { _country?: string }
        Returns: {
          country_code: string
          days: number
          kind: string
          paid_on: string
          source_id: string
        }[]
      }
      transfer_unbatched_alerts_tick: {
        Args: { _limit?: number }
        Returns: number
      }
      transfer_unbatched_told: { Args: { _source: string }; Returns: boolean }
      transfer_undo_code: { Args: { _batch: string }; Returns: string }
      transfer_verdict_label: {
        Args: { _hold: string; _officer: boolean; _verdict: string }
        Returns: string
      }
      trust_snapshot_take: { Args: Record<PropertyKey, never>; Returns: number }
      ui_translation_publish: {
        Args: { _keys: string[]; _locale: string }
        Returns: number
      }
      ui_translation_review: {
        Args: { _keys: string[]; _locale: string }
        Returns: number
      }
      ui_translation_save: {
        Args: { _items: Json; _locale: string; _review?: boolean }
        Returns: number
      }
      ui_translation_unpublish: {
        Args: { _keys: string[]; _locale: string }
        Returns: number
      }
      ui_translations_for: { Args: { _locale: string }; Returns: Json }
      unified_currency: { Args: Record<PropertyKey, never>; Returns: string }
      unlock_context_allows: {
        Args: { _op: string; _orphan: string }
        Returns: boolean
      }
      unlock_editable_fields: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      unlock_quorum: { Args: Record<PropertyKey, never>; Returns: number }
      unsent_text: { Args: { _months: Json }; Returns: string }
      unsubscribe_by_token: { Args: { _token: string }; Returns: boolean }
      verify_document: {
        Args: { _id: string; _note?: string; _verified: boolean }
        Returns: undefined
      }
      verify_ledger_receipt: {
        Args: { _month: string; _receipt: string; _sponsorship: string }
        Returns: Json
      }
      write_audit: {
        Args: {
          _action: string
          _entity: string
          _entity_id: string
          _meta?: Json
        }
        Returns: undefined
      }
      write_timeline: {
        Args: { _detail?: string; _event_type: string; _orphan: string }
        Returns: undefined
      }
    }
    Enums: {
      access_status: "pending" | "approved" | "rejected" | "revoked"
      age_band:
        | "under_6"
        | "age_6_11"
        | "age_12_14"
        | "age_15_17"
        | "age_18_plus"
        | "unknown"
      app_role: "admin" | "sponsor" | "care_org" | "guardian"
      assessment_phase: "baseline" | "progress" | "final"
      email_state: "pending" | "sent" | "failed" | "skipped"
      enrollment_role:
        | "supervisor"
        | "jurist"
        | "guardian"
        | "trustee"
        | "mentor"
      enrollment_status:
        | "proposed"
        | "funded"
        | "paused"
        | "completed"
        | "cancelled"
      need_category:
        | "education"
        | "health"
        | "food"
        | "housing"
        | "clothing"
        | "other"
      notification_kind:
        | "welcome"
        | "orphan_approved"
        | "orphan_rejected"
        | "organization_approved"
        | "organization_rejected"
        | "sponsorship_started"
        | "payment_succeeded"
        | "payment_failed"
        | "report_published"
        | "report_rejected"
        | "other"
        | "pledge_preparing"
        | "pledge_delivered"
      org_status: "pending" | "approved" | "suspended" | "rejected"
      orphan_doc_type:
        | "death_certificate"
        | "birth_certificate"
        | "guardianship_proof"
        | "orphan_id"
        | "guardian_id"
        | "income_proof"
        | "school_record"
        | "medical_report"
        | "photo_consent"
        | "other"
      orphan_status:
        | "draft"
        | "submitted"
        | "under_review"
        | "approved"
        | "rejected"
        | "fully_sponsored"
        | "archived"
      payment_status: "pending" | "paid" | "failed" | "refunded" | "disputed"
      photo_consent_state: "none" | "face_hidden" | "granted" | "withdrawn"
      processing_basis:
        | "guardian_consent"
        | "legitimate_interest"
        | "legal_obligation"
        | "vital_interest"
      profile_section:
        | "education"
        | "health"
        | "family"
        | "social"
        | "aspiration"
        | "supervisor_note"
      program_category:
        | "education"
        | "rehabilitation"
        | "psychosocial"
        | "health"
        | "essentials"
      program_kind: "service" | "qualification"
      program_level: "foundational" | "applied" | "advanced"
      program_status: "draft" | "active" | "archived"
      qualification_stage:
        | "concept"
        | "trait"
        | "system"
        | "actions"
        | "measurement"
        | "qualified"
      rejection_code:
        | "documents_missing"
        | "documents_unclear"
        | "documents_inconsistent"
        | "identity_unverified"
        | "guardianship_unproven"
        | "needs_unjustified"
        | "duplicate_profile"
        | "photo_consent_missing"
        | "other"
      report_status: "submitted" | "approved" | "rejected"
      sponsorship_status:
        | "pending_payment"
        | "active"
        | "paused"
        | "cancelled"
        | "completed"
      sponsorship_type: "monthly" | "one_time" | "partial"
      unit_progress: "pending" | "submitted" | "returned" | "accepted"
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
      access_status: ["pending", "approved", "rejected", "revoked"],
      age_band: [
        "under_6",
        "age_6_11",
        "age_12_14",
        "age_15_17",
        "age_18_plus",
        "unknown",
      ],
      app_role: ["admin", "sponsor", "care_org", "guardian"],
      assessment_phase: ["baseline", "progress", "final"],
      email_state: ["pending", "sent", "failed", "skipped"],
      enrollment_role: [
        "supervisor",
        "jurist",
        "guardian",
        "trustee",
        "mentor",
      ],
      enrollment_status: [
        "proposed",
        "funded",
        "paused",
        "completed",
        "cancelled",
      ],
      need_category: [
        "education",
        "health",
        "food",
        "housing",
        "clothing",
        "other",
      ],
      notification_kind: [
        "welcome",
        "orphan_approved",
        "orphan_rejected",
        "organization_approved",
        "organization_rejected",
        "sponsorship_started",
        "payment_succeeded",
        "payment_failed",
        "report_published",
        "report_rejected",
        "other",
        "pledge_preparing",
        "pledge_delivered",
      ],
      org_status: ["pending", "approved", "suspended", "rejected"],
      orphan_doc_type: [
        "death_certificate",
        "birth_certificate",
        "guardianship_proof",
        "orphan_id",
        "guardian_id",
        "income_proof",
        "school_record",
        "medical_report",
        "photo_consent",
        "other",
      ],
      orphan_status: [
        "draft",
        "submitted",
        "under_review",
        "approved",
        "rejected",
        "fully_sponsored",
        "archived",
      ],
      payment_status: ["pending", "paid", "failed", "refunded", "disputed"],
      photo_consent_state: ["none", "face_hidden", "granted", "withdrawn"],
      processing_basis: [
        "guardian_consent",
        "legitimate_interest",
        "legal_obligation",
        "vital_interest",
      ],
      profile_section: [
        "education",
        "health",
        "family",
        "social",
        "aspiration",
        "supervisor_note",
      ],
      program_category: [
        "education",
        "rehabilitation",
        "psychosocial",
        "health",
        "essentials",
      ],
      program_kind: ["service", "qualification"],
      program_level: ["foundational", "applied", "advanced"],
      program_status: ["draft", "active", "archived"],
      qualification_stage: [
        "concept",
        "trait",
        "system",
        "actions",
        "measurement",
        "qualified",
      ],
      rejection_code: [
        "documents_missing",
        "documents_unclear",
        "documents_inconsistent",
        "identity_unverified",
        "guardianship_unproven",
        "needs_unjustified",
        "duplicate_profile",
        "photo_consent_missing",
        "other",
      ],
      report_status: ["submitted", "approved", "rejected"],
      sponsorship_status: [
        "pending_payment",
        "active",
        "paused",
        "cancelled",
        "completed",
      ],
      sponsorship_type: ["monthly", "one_time", "partial"],
      unit_progress: ["pending", "submitted", "returned", "accepted"],
    },
  },
} as const
