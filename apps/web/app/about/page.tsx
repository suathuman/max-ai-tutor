// MAX-GELISTIRME.md §5.10 /about — mono, sol hizalı, --t-micro.
import { Button } from "../../components/Button/Button";

export default function AboutPage() {
  return (
    <main className="about safe-b safe-x">
      <Button variant="quiet" href="/settings">
        ZURÜCK (GERİ)
      </Button>
      <div className="about__body mono">
        <p className="about__title">MAX 0.1.0</p>
        <p>entworfen von Suat Human · Zürich</p>
        <p>2026</p>
        <p className="about__gap">Verwendete Dienste (Kullanılan servisler):</p>
        <p>Gemini (Gespräch + Analyse / konuşma + analiz) · Supabase (Datenbank + Edge Functions / veritabanı + Edge Functions)</p>
      </div>
    </main>
  );
}
