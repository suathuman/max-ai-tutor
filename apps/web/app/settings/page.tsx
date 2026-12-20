"use client";
// MAX-GELISTIRME.md §5.8 /settings. Yalnız GERÇEKTEN bir şeyi değiştiren
// kontroller var — bildirim/sessiz saatler/ses kaydı saklama gibi arkasında
// hiçbir sistem olmayan maddeler kasıtlı olarak burada YOK (§D8/§8.8: sahte
// toggle koymamak). lib/settings.ts localStorage'a yazıyor, /call bunları
// mount'ta okuyor.
import { useEffect, useState } from "react";
import { Shell } from "../../components/Shell/Shell";
import { Button } from "../../components/Button/Button";
import { Toggle } from "../../components/Toggle/Toggle";
import { LanguageSetting } from "./language-setting";
import {
  getCaptionsDefault,
  setCaptionsDefault,
  getShowRestControl,
  setShowRestControl,
  getShowTalkRatio,
  setShowTalkRatio,
} from "../../lib/settings";

export default function SettingsPage() {
  const [captionsDefault, setCaptionsDefaultState] = useState(false);
  const [showRest, setShowRestState] = useState(true);
  const [showTalk, setShowTalkState] = useState(false);

  useEffect(() => {
    setCaptionsDefaultState(getCaptionsDefault());
    setShowRestState(getShowRestControl());
    setShowTalkState(getShowTalkRatio());
  }, []);

  return (
    <Shell
      stage="flow"
      chrome={
        <>
          <span className="label">Einstellungen (Ayarlar)</span>
          <Button variant="quiet" href="/">
            ZURÜCK (GERİ)
          </Button>
        </>
      }
    >
      <section className="settings__section">
        <h2 className="label settings__section-title">SITZUNG (SEANS)</h2>
        <Toggle
          label="Untertitel standardmässig an (Altyazı varsayılan olarak açık)"
          checked={captionsDefault}
          onChange={(v) => {
            setCaptionsDefaultState(v);
            setCaptionsDefault(v);
          }}
        />
        <Toggle
          label="Ruhezustand-Kontrolle anzeigen (Ekranı dinlendirme kontrolünü göster)"
          checked={showRest}
          onChange={(v) => {
            setShowRestState(v);
            setShowRestControl(v);
          }}
        />
        <Toggle
          label="Redeanteil während der Sitzung anzeigen (Seans sırasında konuşma payını göster)"
          checked={showTalk}
          onChange={(v) => {
            setShowTalkState(v);
            setShowTalkRatio(v);
          }}
        />
      </section>

      <section className="settings__section">
        <h2 className="label settings__section-title">DİL</h2>
        <LanguageSetting />
      </section>

      <section className="settings__section">
        <h2 className="label settings__section-title">DATEN (VERİ)</h2>
        <a className="settings__link" href="/settings/events">
          <span>Anstehende Termine (Yaklaşan Randevular)</span>
          <span aria-hidden="true">→</span>
        </a>
        <a className="settings__link" href="/settings/content">
          <span>Input-Diät (Girdi Diyeti)</span>
          <span aria-hidden="true">→</span>
        </a>
        <a className="settings__link" href="/settings/memory">
          <span>Gedächtnis (Hafıza)</span>
          <span aria-hidden="true">→</span>
        </a>
        <a className="settings__link" href="/api/settings/export">
          <span>Meine Daten herunterladen (Verilerimi indir)</span>
          <span aria-hidden="true">↓</span>
        </a>
        <a className="settings__link settings__link--destructive" href="/settings/delete">
          <span>Konto löschen (Hesabı sil)</span>
          <span aria-hidden="true">→</span>
        </a>
      </section>

      <section className="settings__section">
        <h2 className="label settings__section-title">ÜBER (Hakkında)</h2>
        <a className="settings__link" href="/settings/max">
          <span>Über Max (Max hakkında)</span>
          <span aria-hidden="true">→</span>
        </a>
        <a className="settings__link" href="/settings/health">
          <span>Sistem Sağlığı</span>
          <span aria-hidden="true">→</span>
        </a>
        <a className="settings__link" href="/about">
          <span>Impressum (Künye)</span>
          <span aria-hidden="true">→</span>
        </a>
      </section>
    </Shell>
  );
}
