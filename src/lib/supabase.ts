import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Client code uses the public anon key only. Row-level security allows reads and nothing else.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;
