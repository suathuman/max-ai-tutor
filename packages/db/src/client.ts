// Server-side only (service role). Never import this from client components —
// it needs SUPABASE_DB_URL / SUPABASE_SERVICE_ROLE_KEY, both secret.
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

// Bağlantı havuzu neden globalThis üzerinde (2026-08-18):
// Modül seviyesindeki basit bir `let _db` yetmiyor. Next.js dev'de HMR her
// derlemede modülü yeniden değerlendiriyor ve route handler'lar ayrı modül
// kayıtlarında yükleniyor — her biri KENDİ postgres havuzunu açıyordu
// (postgres.js varsayılanı max=10). Supabase'in max_connections değeri 60 ve
// ~17'si Supabase'in kendi servislerinde; birkaç sayfa gezmek slotları
// tüketip rastgele sayfaları 500'e düşürüyordu ("sorry, too many clients
// already" / "remaining connection slots are reserved for SUPERUSER").
// globalThis, HMR ve modül çoğaltmasından sağ çıkan tek yer.
const GLOBAL_KEY = "__maxDbPool__" as const;

type Db = ReturnType<typeof drizzle<typeof schema>>;
const globalRef = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Db };

export function getDb() {
  const cached = globalRef[GLOBAL_KEY];
  if (cached) return cached;

  const connectionString = process.env.SUPABASE_DB_URL;
  if (!connectionString) {
    throw new Error("SUPABASE_DB_URL is not set");
  }

  const client = postgres(connectionString, {
    prepare: false,
    // Tek kullanıcılı uygulama (DECISIONS.md, Örtük karar 1) — 4 eşzamanlı
    // sorgu fazlasıyla yeter ve slot tükenmesine karşı tavan görevi görür.
    max: 4,
    // Boşta kalan bağlantıyı 20 sn sonra kapat: sekmeler arası gezinmede
    // bağlantı birikmesin.
    idle_timeout: 20,
    // Havuzdaki bağlantıyı 30 dk'da bir tazele (yarım kalmış TCP'ye karşı).
    max_lifetime: 60 * 30,
    // DB doluysa sonsuza kadar bekleyip sayfayı asmak yerine hızlı hata ver.
    connect_timeout: 10,
  });

  const db = drizzle(client, { schema });
  globalRef[GLOBAL_KEY] = db;
  return db;
}

export * as schema from "./schema/index.js";
