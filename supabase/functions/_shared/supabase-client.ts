// Shared service-role Supabase client for Edge Functions.
// Deno runtime — imported via the npm: specifier (Supabase Edge Functions
// support this directly, unlike importing our own unpublished pnpm workspace
// packages, see session-start/index.ts header comment).
import { createClient } from "npm:@supabase/supabase-js@2";

export function getServiceClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}
