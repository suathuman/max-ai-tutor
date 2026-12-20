// Tarayıcıdan (apps/web) doğrudan Edge Function'a fetch atılıyor (farklı origin —
// localhost:3000 -> *.supabase.co), bu yüzden CORS başlıkları zorunlu. Bunlar
// olmadan tarayıcı isteği sessizce engelliyor (network sekmesinde CORS hatası
// görünür ama uygulama kodunda try/catch bunu normal bir hata gibi yutuyor).
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return Response.json(body, {
    ...init,
    headers: { ...corsHeaders, ...(init?.headers ?? {}) },
  });
}

export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  return null;
}
