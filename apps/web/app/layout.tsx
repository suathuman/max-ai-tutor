import type { Metadata, Viewport } from "next";
import "./globals.css";
// tokens.css globals.css'ten SONRA import ediliyor (tasarim/README.md) — body
// kuralları kasıtlı olarak yeni tasarım sistemine göre kazanır, sınıf isimleri
// (call-button, orb, vb.) çakışmadığı için mevcut ekranlar bozulmaz.
import "../styles/tokens.css";
import { fontVars } from "../lib/fonts";
import { RegisterServiceWorker } from "./register-sw";
import { ErrorReportingInit } from "./error-reporting-init";
import { ModelHealthBanner } from "./model-health-banner";

export const metadata: Metadata = {
  title: "Max",
  description: "Dein Deutsch-Sprachpartner (Sesli Almanca sohbet arkadaşın)",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#EFEAE0", // --ground (Papier) — tasarim/PAPIER.md
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // §7.3 — kök dil Türkçe (arayüz iskeleti). Almanca bloklar (Max'ın sesi,
  // veri etiketleri) her sayfada ayrı ayrı lang="de" ile işaretlenir; bu hem
  // hyphens:auto'nun doğru sözlüğü kullanmasını hem ekran okuyucunun doğru
  // telaffuz etmesini sağlar (Almanca cümleyi Türkçe sesle okumak anlaşılmaz).
  return (
    <html lang="tr" className={fontVars}>
      <body>
        <ModelHealthBanner />
        {children}
        <RegisterServiceWorker />
        <ErrorReportingInit />
      </body>
    </html>
  );
}
