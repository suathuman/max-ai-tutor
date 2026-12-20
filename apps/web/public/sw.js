// Kullanıcı bildirdi (2026-07-31): sayfalar yenilendiğinde/açıldığında
// bazen bir dakikadan uzun sürüyordu. Kök sebep muhtemelen bu service
// worker'ın eski bir sürümü — birden fazla production build (her biri
// farklı JS/CSS içerik hash'i üretiyor) sırasında tarayıcıda "waiting"
// durumunda takılı kalmış olabilir, network-first navigasyon fetch'inde
// açık bir timeout da yoktu. Güvenli çözüm: bu sürüm kendini temizleyip
// KAYDINI SİLİYOR — artık hiçbir isteği önbelleklemiyor/yakalamıyor.
// register-sw.tsx artık yeni bir kayıt açmıyor (bkz. layout.tsx).
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.registration.unregister();
      const clients = await self.clients.matchAll({ type: "window" });
      clients.forEach((client) => client.navigate(client.url));
    })(),
  );
});
