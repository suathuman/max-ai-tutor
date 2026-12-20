// NATIVE.md §8.2 "Yol A" (2026-08-04) — mevcut kullanıcının hafızasını
// yeni bir auth.users hesabına GÜVENLE devretmenin TEK GÜVENLİ yolu:
// auth.users satırını, MEVCUT UUID'yle oluşturmak. Hiçbir satır
// güncellenmiyor — profiles/memories/sessions/vb. HİÇBİRİ değişmiyor,
// yalnızca o UUID artık GERÇEK bir auth kimliğine de sahip oluyor.
//
// ⚠⚠⚠ BU SCRIPT BİLEREK ÇALIŞTIRILMADI ⚠⚠⚠
// Gerekçe (DESIGN-NOTES.md'de detaylı): kullanıcının GERÇEK e-postasına
// bağlı, GERÇEK bir auth.users satırı oluşturmak — NATIVE.md'nin kendi
// §18 son notu: "§8 (veri devralma) — o adımı yorgunken yapma." Bugünkü
// tur zaten çok büyük bir turdaydı; bu, geri dönüşü NET olarak zor olan
// (auth.users satırını silmek Supabase Auth'un kendi mantığını
// etkileyebilir) TEK adım — kullanıcının GERÇEK e-postasını (bu script'e
// elle girilmesi gereken) ve açık onayını gerektiriyor. Script hazır,
// doğrulama sorguları hazır — çalıştırma kararı kullanıcıya bırakıldı.
//
// Kullanım (yalnız kullanıcı hazır olduğunda):
//   1. Aşağıdaki EXISTING_UID ve REAL_EMAIL'i doldur.
//   2. §0.4 baseline'ı tekrar çalıştır, sayıları not al.
//   3. node --env-file=.env.local scripts/claim-existing-user.mjs
//   4. §8.5'in doğrulama listesini uygula (GERÇEK bir seans dahil).
import { createClient } from "@supabase/supabase-js";

const EXISTING_UID = ""; // <- profiles.id (mevcut, NEXT_PUBLIC_MAX_USER_ID)
const REAL_EMAIL = ""; // <- kullanıcının GERÇEK e-postası

if (!EXISTING_UID || !REAL_EMAIL) {
  console.error("EXISTING_UID ve REAL_EMAIL doldurulmadan bu script BİLEREK çalışmıyor.");
  process.exit(1);
}

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// §8.2 Durum 1/2 ayrımı — önce kontrol et, kör kör oluşturma.
const { data: existing } = await admin.auth.admin.getUserById(EXISTING_UID);
if (existing?.user) {
  console.error(`auth.users'da ${EXISTING_UID} zaten var (email: ${existing.user.email}) — Yol A gereksiz, zaten devralınmış.`);
  process.exit(1);
}

console.log(`auth.users'da ${EXISTING_UID} YOK — Admin API ile BELİRLİ bu ID'yle oluşturuluyor...`);
const { data, error } = await admin.auth.admin.createUser({
  id: EXISTING_UID,
  email: REAL_EMAIL,
  email_confirm: true,
});

if (error) {
  console.error("Oluşturma başarısız:", error.message);
  console.error("Eğer 'id' parametresi desteklenmiyorsa → NATIVE.md §8.3 Yol B'ye geç (veri taşıma, daha riskli).");
  process.exit(1);
}

console.log("Başarılı:", data.user.id, data.user.email);
console.log("Şimdi NATIVE.md §8.5'in doğrulama listesini uygula (gerçek seans dahil).");
