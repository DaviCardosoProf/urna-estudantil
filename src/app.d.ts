import type { Identity } from './lib/access';
import type { SupabaseClient } from '@supabase/supabase-js';
declare global {
  namespace App {
    interface PageState {
      homeDialog?: string;
      returnHome?: boolean;
    }
    interface Locals {
      preparing?: boolean;
      user: Identity | null;
      supabase?: SupabaseClient;
    }
  }
}
export {};
