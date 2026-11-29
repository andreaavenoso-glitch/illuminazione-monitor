import { redirect } from "next/navigation";

// La pagina iniziale e' l'analisi giornaliera dei portali nazionali (poi Regioni, Sintesi giornaliera, Storico).
export default function HomePage() {
  redirect("/level1");
}
