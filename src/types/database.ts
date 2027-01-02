export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      book_private_notes: {
        Row: {
          book_id: string;
          note: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          book_id: string;
          note: string;
          user_id: string;
        };
        Update: {
          book_id?: string;
          note?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "book_private_notes_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: true;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "book_private_notes_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: true;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
        ];
      };
      book_reviews: {
        Row: {
          body: string;
          book_id: string;
          created_at: string;
          shared_at: string | null;
          spoiler: boolean;
          updated_at: string;
          user_id: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          book_id: string;
          created_at?: string;
          shared_at?: string | null;
          spoiler?: boolean;
          updated_at?: string;
          user_id: string;
          visibility?: string;
        };
        Update: {
          body?: string;
          book_id?: string;
          created_at?: string;
          shared_at?: string | null;
          spoiler?: boolean;
          updated_at?: string;
          user_id?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "book_reviews_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: true;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "book_reviews_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: true;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
        ];
      };
      editions: {
        Row: {
          asin: string | null;
          author: string;
          binding: string | null;
          cover_url: string | null;
          edition_year: number | null;
          format: string | null;
          height_mm: number | null;
          id: string;
          isbn13: string | null;
          page_count: number | null;
          published_year: number | null;
          publisher: string | null;
          thickness_mm: number | null;
          title: string | null;
          work_id: string;
        };
        ComputedFields: never;
        Insert: {
          asin?: string | null;
          author?: string;
          binding?: string | null;
          cover_url?: string | null;
          edition_year?: number | null;
          format?: string | null;
          height_mm?: number | null;
          id?: string;
          isbn13?: string | null;
          page_count?: number | null;
          published_year?: number | null;
          publisher?: string | null;
          thickness_mm?: number | null;
          title?: string | null;
          work_id: string;
        };
        Update: {
          asin?: string | null;
          author?: string;
          binding?: string | null;
          cover_url?: string | null;
          edition_year?: number | null;
          format?: string | null;
          height_mm?: number | null;
          id?: string;
          isbn13?: string | null;
          page_count?: number | null;
          published_year?: number | null;
          publisher?: string | null;
          thickness_mm?: number | null;
          title?: string | null;
          work_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "editions_work_id_fkey";
            columns: ["work_id"];
            isOneToOne: false;
            referencedRelation: "works";
            referencedColumns: ["id"];
          },
        ];
      };
      external_ids: {
        Row: {
          edition_id: string | null;
          external_id: string;
          source: string;
          work_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          edition_id?: string | null;
          external_id: string;
          source: string;
          work_id?: string | null;
        };
        Update: {
          edition_id?: string | null;
          external_id?: string;
          source?: string;
          work_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "external_ids_edition_id_fkey";
            columns: ["edition_id"];
            isOneToOne: false;
            referencedRelation: "editions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "external_ids_work_id_fkey";
            columns: ["work_id"];
            isOneToOne: false;
            referencedRelation: "works";
            referencedColumns: ["id"];
          },
        ];
      };
      feed_comments: {
        Row: {
          body: string;
          book_id: string | null;
          created_at: string;
          id: string;
          post_id: string | null;
          read_number: number | null;
          review_id: string | null;
          session_id: string | null;
          target_kind: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          book_id?: string | null;
          created_at?: string;
          id?: string;
          post_id?: string | null;
          read_number?: number | null;
          review_id?: string | null;
          session_id?: string | null;
          target_kind: string;
          user_id?: string;
        };
        Update: {
          body?: string;
          book_id?: string | null;
          created_at?: string;
          id?: string;
          post_id?: string | null;
          read_number?: number | null;
          review_id?: string | null;
          session_id?: string | null;
          target_kind?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feed_comments_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_comments_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_comments_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "reading_group_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_comments_review_id_fkey";
            columns: ["review_id"];
            isOneToOne: false;
            referencedRelation: "book_reviews";
            referencedColumns: ["book_id"];
          },
          {
            foreignKeyName: "feed_comments_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "reading_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      feed_likes: {
        Row: {
          book_id: string | null;
          created_at: string;
          id: string;
          post_id: string | null;
          read_number: number | null;
          review_id: string | null;
          session_id: string | null;
          target_kind: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          book_id?: string | null;
          created_at?: string;
          id?: string;
          post_id?: string | null;
          read_number?: number | null;
          review_id?: string | null;
          session_id?: string | null;
          target_kind: string;
          user_id?: string;
        };
        Update: {
          book_id?: string | null;
          created_at?: string;
          id?: string;
          post_id?: string | null;
          read_number?: number | null;
          review_id?: string | null;
          session_id?: string | null;
          target_kind?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feed_likes_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_likes_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_likes_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "reading_group_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_likes_review_id_fkey";
            columns: ["review_id"];
            isOneToOne: false;
            referencedRelation: "book_reviews";
            referencedColumns: ["book_id"];
          },
          {
            foreignKeyName: "feed_likes_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "reading_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      friend_email_requests: {
        Row: {
          created_at: string;
          declined_at: string | null;
          email: string;
          expires_at: string;
          id: string;
          requester_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          declined_at?: string | null;
          email: string;
          expires_at?: string;
          id?: string;
          requester_id: string;
        };
        Update: {
          created_at?: string;
          declined_at?: string | null;
          email?: string;
          expires_at?: string;
          id?: string;
          requester_id?: string;
        };
        Relationships: [];
      };
      friend_invite_codes: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          invite_code: string;
          owner_id: string;
          redeemed_at: string | null;
          redeemed_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          invite_code: string;
          owner_id: string;
          redeemed_at?: string | null;
          redeemed_by?: string | null;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          invite_code?: string;
          owner_id?: string;
          redeemed_at?: string | null;
          redeemed_by?: string | null;
        };
        Relationships: [];
      };
      friendships: {
        Row: {
          blocked_by: string | null;
          created_at: string;
          requested_by: string;
          state: string;
          updated_at: string;
          user_high: string;
          user_low: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_by?: string | null;
          created_at?: string;
          requested_by: string;
          state: string;
          updated_at?: string;
          user_high: string;
          user_low: string;
        };
        Update: {
          blocked_by?: string | null;
          created_at?: string;
          requested_by?: string;
          state?: string;
          updated_at?: string;
          user_high?: string;
          user_low?: string;
        };
        Relationships: [];
      };
      offline_session_receipts: {
        Row: {
          book_id: string;
          operation_id: string;
          session_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          book_id: string;
          operation_id: string;
          session_id: string;
          user_id: string;
        };
        Update: {
          book_id?: string;
          operation_id?: string;
          session_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profile_share_invites: {
        Row: {
          access_level: string;
          created_at: string;
          expires_at: string;
          id: string;
          invite_code: string;
          owner_id: string;
          redeemed_at: string | null;
          redeemed_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          access_level: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          invite_code: string;
          owner_id: string;
          redeemed_at?: string | null;
          redeemed_by?: string | null;
        };
        Update: {
          access_level?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          invite_code?: string;
          owner_id?: string;
          redeemed_at?: string | null;
          redeemed_by?: string | null;
        };
        Relationships: [];
      };
      profile_shares: {
        Row: {
          access_level: string;
          created_at: string;
          owner_id: string;
          updated_at: string;
          viewer_id: string;
        };
        ComputedFields: never;
        Insert: {
          access_level: string;
          created_at?: string;
          owner_id: string;
          updated_at?: string;
          viewer_id: string;
        };
        Update: {
          access_level?: string;
          created_at?: string;
          owner_id?: string;
          updated_at?: string;
          viewer_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar: string | null;
          created_at: string;
          display_name: string;
          id: string;
          tracking_start_date: string;
          tracking_start_goal_minutes: number | null;
        };
        ComputedFields: never;
        Insert: {
          avatar?: string | null;
          created_at?: string;
          display_name?: string;
          id: string;
          tracking_start_date?: string;
          tracking_start_goal_minutes?: number | null;
        };
        Update: {
          avatar?: string | null;
          created_at?: string;
          display_name?: string;
          id?: string;
          tracking_start_date?: string;
          tracking_start_goal_minutes?: number | null;
        };
        Relationships: [];
      };
      reader_shelf_books: {
        Row: {
          added_at: string;
          book_id: string;
          shelf_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          book_id: string;
          shelf_id: string;
          user_id?: string;
        };
        Update: {
          added_at?: string;
          book_id?: string;
          shelf_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reader_shelf_books_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reader_shelf_books_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reader_shelf_books_shelf_id_fkey";
            columns: ["shelf_id"];
            isOneToOne: false;
            referencedRelation: "reader_shelves";
            referencedColumns: ["id"];
          },
        ];
      };
      reader_shelves: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          updated_at: string;
          user_id: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          updated_at?: string;
          user_id?: string;
          visibility?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          updated_at?: string;
          user_id?: string;
          visibility?: string;
        };
        Relationships: [];
      };
      reading_challenges: {
        Row: {
          book_author: string | null;
          book_title: string | null;
          created_at: string;
          creator_id: string;
          ended_at: string | null;
          ended_by: string | null;
          id: string;
          kind: string;
          opponent_id: string;
          start_date: string;
          target: number | null;
          work_id: string | null;
          year: number | null;
        };
        ComputedFields: never;
        Insert: {
          book_author?: string | null;
          book_title?: string | null;
          created_at?: string;
          creator_id: string;
          ended_at?: string | null;
          ended_by?: string | null;
          id?: string;
          kind: string;
          opponent_id: string;
          start_date: string;
          target?: number | null;
          work_id?: string | null;
          year?: number | null;
        };
        Update: {
          book_author?: string | null;
          book_title?: string | null;
          created_at?: string;
          creator_id?: string;
          ended_at?: string | null;
          ended_by?: string | null;
          id?: string;
          kind?: string;
          opponent_id?: string;
          start_date?: string;
          target?: number | null;
          work_id?: string | null;
          year?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "reading_challenges_work_id_fkey";
            columns: ["work_id"];
            isOneToOne: false;
            referencedRelation: "works";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_goal_history: {
        Row: {
          changed_at: string;
          effective_date: string;
          target_minutes: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          changed_at?: string;
          effective_date: string;
          target_minutes: number;
          user_id: string;
        };
        Update: {
          changed_at?: string;
          effective_date?: string;
          target_minutes?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      reading_goals: {
        Row: {
          books_target: number;
          daily_minutes_target: number;
          user_id: string;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          books_target?: number;
          daily_minutes_target?: number;
          user_id: string;
          year: number;
        };
        Update: {
          books_target?: number;
          daily_minutes_target?: number;
          user_id?: string;
          year?: number;
        };
        Relationships: [];
      };
      reading_group_members: {
        Row: {
          added_at: string;
          group_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          group_id: string;
          user_id: string;
        };
        Update: {
          added_at?: string;
          group_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_group_members_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "reading_groups";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_group_posts: {
        Row: {
          body: string;
          created_at: string;
          group_id: string;
          id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          group_id: string;
          id?: string;
          user_id?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          group_id?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_group_posts_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "reading_groups";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_groups: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          owner_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          owner_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          owner_id?: string;
        };
        Relationships: [];
      };
      reading_passes: {
        Row: {
          finished_local_time: string | null;
          finished_noted_at: string | null;
          finished_on: string | null;
          number: number;
          position: number;
          started_noted_at: string | null;
          started_on: string | null;
          status: string;
          user_book_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          finished_local_time?: string | null;
          finished_noted_at?: string | null;
          finished_on?: string | null;
          number: number;
          position: number;
          started_noted_at?: string | null;
          started_on?: string | null;
          status: string;
          user_book_id: string;
          user_id: string;
        };
        Update: {
          finished_local_time?: string | null;
          finished_noted_at?: string | null;
          finished_on?: string | null;
          number?: number;
          position?: number;
          started_noted_at?: string | null;
          started_on?: string | null;
          status?: string;
          user_book_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_passes_user_book_id_fkey";
            columns: ["user_book_id"];
            isOneToOne: false;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_passes_user_book_id_fkey";
            columns: ["user_book_id"];
            isOneToOne: false;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_plans: {
        Row: {
          activity_mode: string;
          book_id: string;
          finish_by: string | null;
          minutes_per_day: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          activity_mode?: string;
          book_id: string;
          finish_by?: string | null;
          minutes_per_day: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          activity_mode?: string;
          book_id?: string;
          finish_by?: string | null;
          minutes_per_day?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_plans_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: true;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_plans_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: true;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_progress_checkpoints: {
        Row: {
          previous_page: number;
          previous_session_id: string | null;
          session_id: string;
          user_book_id: string;
        };
        ComputedFields: never;
        Insert: {
          previous_page: number;
          previous_session_id?: string | null;
          session_id: string;
          user_book_id: string;
        };
        Update: {
          previous_page?: number;
          previous_session_id?: string | null;
          session_id?: string;
          user_book_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_progress_checkpoints_previous_session_id_fkey";
            columns: ["previous_session_id"];
            isOneToOne: false;
            referencedRelation: "reading_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_progress_checkpoints_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: true;
            referencedRelation: "reading_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_progress_checkpoints_user_book_id_fkey";
            columns: ["user_book_id"];
            isOneToOne: false;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_progress_checkpoints_user_book_id_fkey";
            columns: ["user_book_id"];
            isOneToOne: false;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_session_private_notes: {
        Row: {
          note: string;
          session_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          note: string;
          session_id: string;
          user_id: string;
        };
        Update: {
          note?: string;
          session_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_session_private_notes_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: true;
            referencedRelation: "reading_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_season_entries: {
        Row: {
          activity_mode: string | null;
          id: number;
          is_pick: boolean;
          kind: string;
          minutes: number | null;
          month: string;
          on_date: string;
          pages: number | null;
          season_id: string;
          title: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          activity_mode?: string | null;
          id?: never;
          is_pick: boolean;
          kind: string;
          minutes?: number | null;
          month: string;
          on_date: string;
          pages?: number | null;
          season_id: string;
          title?: string | null;
          user_id: string;
        };
        Update: {
          activity_mode?: string | null;
          id?: never;
          is_pick?: boolean;
          kind?: string;
          minutes?: number | null;
          month?: string;
          on_date?: string;
          pages?: number | null;
          season_id?: string;
          title?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_season_entries_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "reading_seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_season_locks: {
        Row: {
          locked_at: string;
          month: string;
          season_id: string;
        };
        ComputedFields: never;
        Insert: {
          locked_at?: string;
          month: string;
          season_id: string;
        };
        Update: {
          locked_at?: string;
          month?: string;
          season_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_season_locks_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "reading_seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_season_picks: {
        Row: {
          author: string | null;
          month: string;
          season_id: string;
          title: string;
          work_id: string;
        };
        ComputedFields: never;
        Insert: {
          author?: string | null;
          month: string;
          season_id: string;
          title: string;
          work_id: string;
        };
        Update: {
          author?: string | null;
          month?: string;
          season_id?: string;
          title?: string;
          work_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_season_picks_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "reading_seasons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_season_picks_work_id_fkey";
            columns: ["work_id"];
            isOneToOne: false;
            referencedRelation: "works";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_season_players: {
        Row: {
          joined_at: string;
          season_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          joined_at?: string;
          season_id: string;
          user_id: string;
        };
        Update: {
          joined_at?: string;
          season_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_season_players_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "reading_seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_seasons: {
        Row: {
          created_at: string;
          created_by: string | null;
          ended_on: string | null;
          group_id: string;
          id: string;
          months: number;
          start_month: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          ended_on?: string | null;
          group_id: string;
          id?: string;
          months: number;
          start_month: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          ended_on?: string | null;
          group_id?: string;
          id?: string;
          months?: number;
          start_month?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_seasons_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "reading_groups";
            referencedColumns: ["id"];
          },
        ];
      };
      reading_sessions: {
        Row: {
          activity_mode: string;
          audio_end_minute: number | null;
          audio_start_minute: number | null;
          created_at: string;
          duration_minutes: number;
          edition_id: string;
          end_page: number | null;
          estimated_pages: number | null;
          id: string;
          log_type: string;
          pages_read: number | null;
          progress_edition_page_count: number | null;
          progress_end_percent: number | null;
          progress_start_percent: number | null;
          read_number: number;
          session_date: string;
          start_local_time: string | null;
          start_page: number | null;
          user_book_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          activity_mode?: string;
          audio_end_minute?: number | null;
          audio_start_minute?: number | null;
          created_at?: string;
          duration_minutes: number;
          edition_id: string;
          end_page?: number | null;
          estimated_pages?: never;
          id?: string;
          log_type: string;
          pages_read?: number | null;
          progress_edition_page_count?: number | null;
          progress_end_percent?: number | null;
          progress_start_percent?: number | null;
          read_number?: number;
          session_date?: string;
          start_local_time?: string | null;
          start_page?: number | null;
          user_book_id: string;
          user_id: string;
        };
        Update: {
          activity_mode?: string;
          audio_end_minute?: number | null;
          audio_start_minute?: number | null;
          created_at?: string;
          duration_minutes?: number;
          edition_id?: string;
          end_page?: number | null;
          estimated_pages?: never;
          id?: string;
          log_type?: string;
          pages_read?: number | null;
          progress_edition_page_count?: number | null;
          progress_end_percent?: number | null;
          progress_start_percent?: number | null;
          read_number?: number;
          session_date?: string;
          start_local_time?: string | null;
          start_page?: number | null;
          user_book_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reading_sessions_edition_id_fkey";
            columns: ["edition_id"];
            isOneToOne: false;
            referencedRelation: "editions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_sessions_user_book_id_fkey";
            columns: ["user_book_id"];
            isOneToOne: false;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_sessions_user_book_id_fkey";
            columns: ["user_book_id"];
            isOneToOne: false;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
        ];
      };
      shelf_settings: {
        Row: {
          decor: string;
          decor_amount: string;
          decor_items: string[] | null;
          display_mode: string;
          finish: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          decor?: string;
          decor_amount?: string;
          decor_items?: string[] | null;
          display_mode?: string;
          finish?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          decor?: string;
          decor_amount?: string;
          decor_items?: string[] | null;
          display_mode?: string;
          finish?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_books: {
        Row: {
          asin_override: string | null;
          author_override: string | null;
          binding_override: string | null;
          cover_url_override: string | null;
          created_at: string;
          current_page: number;
          description_override: string | null;
          edition_id: string;
          edition_year_override: number | null;
          favorite: boolean;
          finished_on: string | null;
          genres: string[];
          goodreads_added_on: string | null;
          goodreads_book_id: string | null;
          height_mm_override: number | null;
          id: string;
          original_published_year_override: number | null;
          page_count_override: number | null;
          progress_session_id: string | null;
          published_year_override: number | null;
          publisher_override: string | null;
          rating: number | null;
          read_history: NonNullable<Json>;
          series_name_override: string | null;
          series_number_override: number | null;
          series_source_url_override: string | null;
          series_total_override: number | null;
          series_total_source_override: string | null;
          shelf_order: number;
          started_on: string | null;
          status: string;
          tbr_added_on: string | null;
          thickness_mm_override: number | null;
          title_override: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          asin_override?: string | null;
          author_override?: string | null;
          binding_override?: string | null;
          cover_url_override?: string | null;
          created_at?: string;
          current_page?: number;
          description_override?: string | null;
          edition_id: string;
          edition_year_override?: number | null;
          favorite?: boolean;
          finished_on?: string | null;
          genres?: string[];
          goodreads_added_on?: string | null;
          goodreads_book_id?: string | null;
          height_mm_override?: number | null;
          id?: string;
          original_published_year_override?: number | null;
          page_count_override?: number | null;
          progress_session_id?: string | null;
          published_year_override?: number | null;
          publisher_override?: string | null;
          rating?: number | null;
          read_history?: NonNullable<Json>;
          series_name_override?: string | null;
          series_number_override?: number | null;
          series_source_url_override?: string | null;
          series_total_override?: number | null;
          series_total_source_override?: string | null;
          shelf_order?: number;
          started_on?: string | null;
          status?: string;
          tbr_added_on?: string | null;
          thickness_mm_override?: number | null;
          title_override?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          asin_override?: string | null;
          author_override?: string | null;
          binding_override?: string | null;
          cover_url_override?: string | null;
          created_at?: string;
          current_page?: number;
          description_override?: string | null;
          edition_id?: string;
          edition_year_override?: number | null;
          favorite?: boolean;
          finished_on?: string | null;
          genres?: string[];
          goodreads_added_on?: string | null;
          goodreads_book_id?: string | null;
          height_mm_override?: number | null;
          id?: string;
          original_published_year_override?: number | null;
          page_count_override?: number | null;
          progress_session_id?: string | null;
          published_year_override?: number | null;
          publisher_override?: string | null;
          rating?: number | null;
          read_history?: NonNullable<Json>;
          series_name_override?: string | null;
          series_number_override?: number | null;
          series_source_url_override?: string | null;
          series_total_override?: number | null;
          series_total_source_override?: string | null;
          shelf_order?: number;
          started_on?: string | null;
          status?: string;
          tbr_added_on?: string | null;
          thickness_mm_override?: number | null;
          title_override?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_books_edition_id_fkey";
            columns: ["edition_id"];
            isOneToOne: false;
            referencedRelation: "editions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_books_progress_session_id_fkey";
            columns: ["progress_session_id"];
            isOneToOne: false;
            referencedRelation: "reading_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      works: {
        Row: {
          description: string | null;
          id: string;
          original_published_year: number | null;
          series_name: string | null;
          series_number: number | null;
          series_source_url: string | null;
          series_total: number | null;
          series_total_source: string | null;
          title: string | null;
        };
        ComputedFields: never;
        Insert: {
          description?: string | null;
          id?: string;
          original_published_year?: number | null;
          series_name?: string | null;
          series_number?: number | null;
          series_source_url?: string | null;
          series_total?: number | null;
          series_total_source?: string | null;
          title?: string | null;
        };
        Update: {
          description?: string | null;
          id?: string;
          original_published_year?: number | null;
          series_name?: string | null;
          series_number?: number | null;
          series_source_url?: string | null;
          series_total?: number | null;
          series_total_source?: string | null;
          title?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      library_book_modes: {
        Row: {
          modes: string[] | null;
          user_book_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "reading_sessions_user_book_id_fkey";
            columns: ["user_book_id"];
            isOneToOne: false;
            referencedRelation: "library_books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reading_sessions_user_book_id_fkey";
            columns: ["user_book_id"];
            isOneToOne: false;
            referencedRelation: "user_books";
            referencedColumns: ["id"];
          },
        ];
      };
      library_books: {
        Row: {
          asin: string | null;
          author: string | null;
          binding: string | null;
          cover_url: string | null;
          created_at: string;
          current_page: number;
          description: string | null;
          edition_id: string;
          edition_key: string | null;
          edition_year: number | null;
          favorite: boolean;
          finished_on: string | null;
          format: string | null;
          genres: string[];
          goodreads_added_on: string | null;
          goodreads_book_id: string | null;
          height_mm: number | null;
          id: string;
          isbn: string | null;
          notes: string | null;
          original_published_year: number | null;
          page_count: number | null;
          published_year: number | null;
          publisher: string | null;
          rating: number | null;
          read_history: NonNullable<Json>;
          series_name: string | null;
          series_number: number | null;
          series_source_url: string | null;
          series_total: number | null;
          series_total_source: string | null;
          shelf_order: number;
          started_on: string | null;
          status: string;
          tbr_added_on: string | null;
          thickness_mm: number | null;
          title: string | null;
          updated_at: string;
          user_id: string;
          work_id: string;
          work_key: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "editions_work_id_fkey";
            columns: ["work_id"];
            isOneToOne: false;
            referencedRelation: "works";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_books_edition_id_fkey";
            columns: ["edition_id"];
            isOneToOne: false;
            referencedRelation: "editions";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      allowed_cover_url: { Args: { p_url: string }; Returns: boolean };
      are_friends: { Args: { p_other: string }; Returns: boolean };
      book_format: { Args: { p_binding: string }; Returns: string };
      can_view_full: { Args: { p_owner: string }; Returns: boolean };
      can_view_profile: { Args: { p_owner: string }; Returns: boolean };
      cancel_friend_email_request: { Args: { p_id: string }; Returns: boolean };
      catalog_resolve_edition: { Args: { p_ids: Json; p_meta: Json }; Returns: string };
      create_friend_invite: { Args: Record<PropertyKey, never>; Returns: string };
      create_reading_challenge: {
        Args: {
          p_book: string;
          p_kind: string;
          p_opponent: string;
          p_start_date: string;
          p_target: number;
          p_year: number;
        };
        Returns: string;
      };
      create_reading_group: { Args: { p_name: string }; Returns: string };
      delete_reading_session: { Args: { p_session_id: string }; Returns: string };
      edit_reading_session: {
        Args: {
          p_checkpoint_page: number;
          p_expected_updated_at: string;
          p_session: Json;
          p_session_id: string;
        };
        Returns: string;
      };
      end_reading_challenge: { Args: { p_id: string }; Returns: boolean };
      feed_events: {
        Args: { p_group?: string; p_kind?: string; p_limit: number; p_through: string };
        Returns: {
          activity_mode: string;
          author: string;
          cover_url: string;
          duration_minutes: number;
          event_date: string;
          kind: string;
          local_time: string;
          noted_at: string;
          rating: number;
          read_number: number;
          session_id: string;
          title: string;
          user_book_id: string;
          user_id: string;
        }[];
      };
      feed_item_owner: {
        Args: {
          p_book: string;
          p_kind: string;
          p_post: string;
          p_read_number: number;
          p_session: string;
        };
        Returns: string;
      };
      feed_social: { Args: { p_book_ids: string[]; p_post_ids?: string[] }; Returns: Json };
      finish_reading_session: {
        Args: {
          p_book_id: string;
          p_current_page: number;
          p_expected_updated_at: string;
          p_finished_local_time: string;
          p_finished_on: string;
          p_finished_time_zone: string;
          p_rating: number;
          p_review_body: string;
          p_review_spoiler: boolean;
          p_review_visibility: string;
          p_session: Json;
          p_started_on: string;
          p_status: string;
        };
        Returns: string;
      };
      friendship_action: { Args: { p_action: string; p_other: string }; Returns: string };
      get_viewable_profile_summaries: {
        Args: { p_year?: number };
        Returns: {
          annual_goal: number;
          audiobook_minutes: number;
          average_rating: number;
          books_finished: number;
          combined_minutes: number;
          display_name: string;
          favorites_count: number;
          owner_id: string;
          reading_minutes: number;
          sessions_count: number;
          total_minutes: number;
          year: number;
        }[];
      };
      is_group_member: { Args: { p_group: string }; Returns: boolean };
      is_group_owner: { Args: { p_group: string }; Returns: boolean };
      move_shelf_books: {
        Args: { p_book_ids: string[]; p_from: string; p_to: string };
        Returns: number;
      };
      my_confirmed_email: { Args: Record<PropertyKey, never>; Returns: string };
      my_friend_invites: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          expires_at: string;
          id: string;
          invite_code: string;
        }[];
      };
      my_friendships: {
        Args: Record<PropertyKey, never>;
        Returns: {
          avatar: string;
          blocked_by: string;
          created_at: string;
          display_name: string;
          other_id: string;
          requested_by: string;
          state: string;
        }[];
      };
      my_incoming_friend_email_requests: {
        Args: Record<PropertyKey, never>;
        Returns: {
          avatar: string;
          created_at: string;
          display_name: string;
          id: string;
          requester_id: string;
        }[];
      };
      my_reading_groups: { Args: Record<PropertyKey, never>; Returns: Json };
      my_sent_friend_email_requests: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
        }[];
      };
      normalize_isbn13: { Args: { p_input: string }; Returns: string };
      reading_group_activity: { Args: { p_group: string }; Returns: Json };
      reading_group_details: { Args: { p_group: string }; Returns: Json };
      reading_pass_date: { Args: { p_value: Json }; Returns: string };
      rebuild_reading_passes: { Args: { p_book: string }; Returns: undefined };
      request_friendship: { Args: { p_code: string }; Returns: string };
      respond_friend_email_request: { Args: { p_accept: boolean; p_id: string }; Returns: string };
      revoke_friend_invite: { Args: { p_id: string }; Returns: boolean };
      save_read_history_atomic: {
        Args: { p_book_id: string; p_expected_updated_at: string; p_moves: Json; p_updates: Json };
        Returns: number;
      };
      save_reading_session: {
        Args: {
          p_book_id: string;
          p_current_page: number;
          p_expected_updated_at: string;
          p_session: Json;
          p_started_on: string;
          p_status: string;
        };
        Returns: string;
      };
      end_reading_season: { Args: { p_season: string; p_today: string }; Returns: boolean };
      in_season_group: { Args: { p_season: string }; Returns: boolean };
      reading_season_data: { Args: { p_season: string }; Returns: Json };
      set_season_pick: {
        Args: { p_book: string; p_month: string; p_season: string };
        Returns: boolean;
      };
      set_season_player: { Args: { p_playing: boolean; p_season: string }; Returns: boolean };
      start_reading_season: {
        Args: { p_group: string; p_months: number; p_start: string };
        Returns: string;
      };
      send_friend_email_request: { Args: { p_email: string }; Returns: undefined };
      shares_group: { Args: { p_other: string }; Returns: boolean };
      sync_reading_session: {
        Args: {
          p_book_id: string;
          p_current_page: number;
          p_expected_updated_at: string;
          p_operation: string;
          p_session: Json;
          p_started_on: string;
          p_status: string;
        };
        Returns: string;
      };
      valid_genres: { Args: { p_genres: string[] }; Returns: boolean };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
