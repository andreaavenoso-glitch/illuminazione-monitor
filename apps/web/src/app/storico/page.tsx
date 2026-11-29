"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { StoricoOverview } from "@/lib/regions";
import { usd } from "@/lib/usage";

function fmt(d: string | null): string {
  return d ? new Date(d).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "—";
}
const STATO: Record<string, string> = {
  done: "conclusa", running: "in corso", failed: "con errori", interrupted: "interrotta", stopped: "fermata",
  success: "ok", partial: "parziale",
};
const tone = (s: string) => (s === "failed" || s === "interrupted" ? "text-red-700" : s === "running" || s === "partial" ? "text-amber-700" : "text-emerald-700");

export default function StoricoPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["storico"],
    queryFn: () => api.get<StoricoOverview>("/regions/scans/all"),
    refetchInterval: 30000,
  });
  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold">Storico</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Tutte le analisi fatte: prima le fonti nazionali, poi le raccolte sui comuni delle regioni (comprese le letture dal PC).
          Per confrontare due raccolte di una regione, apri la regione e la scheda «Storico».
        </p>
      </header>
      {isLoading && <p className="text-sm text-neutral-500">Caricamento…</p>}
      {data && (
        <>
          <section>
            <h2 className="mb-2 text-sm font-semibold text-neutral-600 dark:text-neutral-300">Fonti nazionali</h2>
            {data.nazionali.length === 0 ? <p className="text-sm text-neutral-500">Nessuna esecuzione registrata.</p> : (
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-neutral-500"><tr><th className="py-1">Quando</th><th>Fonte</th><th>Esito</th><th>Trovati / validi</th></tr></thead>
                <tbody>
                  {data.nazionali.map((j, i) => (
                    <tr key={i} className="border-t align-top dark:border-neutral-800">
                      <td className="py-1.5 text-xs">{fmt(j.iniziata)}</td>
                      <td>{j.fonte}</td>
                      <td>
                        <span className={tone(j.stato)}>{STATO[j.stato] ?? j.stato}</span>
                        {j.errore && <div className="max-w-md break-words text-xs text-red-700">{j.errore.slice(0, 140)}</div>}
                      </td>
                      <td>{j.trovati} / {j.validi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section>
            <h2 className="mb-2 text-sm font-semibold text-neutral-600 dark:text-neutral-300">Raccolte sui comuni</h2>
            {data.raccolte.length === 0 ? <p className="text-sm text-neutral-500">Nessuna raccolta registrata.</p> : (
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-neutral-500">
                  <tr><th className="py-1">Quando</th><th>Regione</th><th>Origine</th><th>Esito</th><th>Comuni letti</th><th>Errori</th><th>Record</th><th>Costo Claude</th></tr>
                </thead>
                <tbody>
                  {data.raccolte.map((r) => (
                    <tr key={r.id} className="border-t dark:border-neutral-800">
                      <td className="py-1.5 text-xs">{fmt(r.iniziata)}</td>
                      <td>{r.regione.startsWith("tutte") ? r.regione : <Link href={`/regions/${encodeURIComponent(r.regione)}`} className="underline">{r.regione}</Link>}</td>
                      <td className="text-xs text-neutral-500">{r.origine}</td>
                      <td className={tone(r.stato)}>{STATO[r.stato] ?? r.stato}</td>
                      <td>{r.letti} / {r.comuni}</td>
                      <td>{r.errori || "—"}</td>
                      <td>{r.record}</td>
                      <td>{r.costo_usd ? usd(r.costo_usd) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}
