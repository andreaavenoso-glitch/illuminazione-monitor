"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { getUser, hasRole } from "@/lib/auth";
import type { Level1Procedura, Level1Procedure, Level1Source } from "@/lib/regions";

const STATO: Record<string, { label: string; cls: string }> = {
  aperto: { label: "aperto", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
  da_verificare: { label: "da verificare", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200" },
  scaduto: { label: "scaduto", cls: "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300" },
};
const CAT: Record<string, string> = { pre_gara: "Pre-gara", manifestazione_interesse: "Manifestazione di interesse", gara: "Gara" };

const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("it-IT") : "—");
const euro = (n: number | null) => (n == null ? "—" : new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n));

function daysLeft(d: string | null): string | null {
  if (!d) return null;
  const n = Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
  return n < 0 ? "scaduta" : n === 0 ? "scade oggi" : `fra ${n} g`;
}

function Tabella({ titolo, righe, vuoto }: { titolo: string; righe: Level1Procedura[]; vuoto: string }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-neutral-600 dark:text-neutral-300">{titolo} ({righe.length})</h3>
      {righe.length === 0 ? <p className="text-sm text-neutral-500">{vuoto}</p> : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-neutral-500">
            <tr><th className="py-1">Stato</th><th>Ente</th><th>Oggetto</th><th>Regione</th><th>Importo</th><th>Scadenza</th><th>Pubblicato</th></tr>
          </thead>
          <tbody>
            {righe.map((r, i) => {
              const st = STATO[r.stato ?? "da_verificare"];
              const left = daysLeft(r.scadenza);
              return (
                <tr key={`${r.url}-${i}`} className="border-t align-top dark:border-neutral-800">
                  <td className="py-1.5"><span className={`rounded-full px-2 py-0.5 text-xs ${st.cls}`}>{st.label}</span></td>
                  <td>{r.ente ?? "—"}</td>
                  <td className="max-w-xl">
                    <a href={r.url} target="_blank" rel="noreferrer" className="underline">{r.titolo ?? r.url}</a>
                    <div className="text-xs text-neutral-500">{CAT[r.categoria]}{r.cig ? ` · CIG ${r.cig}` : ""}</div>
                  </td>
                  <td>{r.regione ?? <span className="text-amber-700">da assegnare</span>}</td>
                  <td>{euro(r.importo)}</td>
                  <td>{day(r.scadenza)}{left && <div className="text-xs text-neutral-500">{left}</div>}</td>
                  <td className="text-xs">{day(r.pubblicato)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** One tab of the "Nazionali" section: the procedures a national portal gave, split in Gare and Avvisi. */
export function Level1Fonte({ fonte }: { fonte: Level1Source }) {
  const qc = useQueryClient();
  const admin = hasRole(getUser(), "admin");
  const [giorni, setGiorni] = useState(30);
  const [msg, setMsg] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["level1-fonte", fonte.id, giorni],
    queryFn: () => api.get<Level1Procedure>(`/level1/${fonte.id}/procedure?giorni=${giorni}`),
    refetchInterval: 60000,
  });
  const run = useMutation({
    mutationFn: () => api.post(`/admin/retry-source/${fonte.id}`),
    onSuccess: () => {
      setMsg("Analisi avviata: i risultati compaiono qui entro pochi minuti.");
      setTimeout(() => { qc.invalidateQueries({ queryKey: ["level1-fonte", fonte.id] }); qc.invalidateQueries({ queryKey: ["level1"] }); }, 20000);
    },
    onError: (e: Error) => setMsg(`Errore: ${e.message}`),
  });
  const r = fonte.ultimo_run;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div>
          <a href={fonte.url} target="_blank" rel="noreferrer" className="font-medium underline">{fonte.nome}</a>
          <span className="ml-2 text-neutral-500">
            ultimo run:{" "}
            {r == null ? "mai eseguito" : (
              <span className={r.status === "failed" ? "text-red-700" : r.status === "partial" ? "text-amber-700" : "text-emerald-700"}>
                {r.status} · {new Date(r.at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })} · {r.found} trovati / {r.valid} validi
              </span>
            )}
          </span>
          {r?.errore && <div className="max-w-3xl break-words text-xs text-red-700">{r.errore.slice(0, 220)}</div>}
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-neutral-500">Periodo
            <select value={giorni} onChange={(e) => setGiorni(Number(e.target.value))} className="ml-1 rounded-lg border border-neutral-300 px-1 py-0.5 text-sm dark:border-neutral-700 dark:bg-neutral-900">
              <option value={7}>7 giorni</option><option value={30}>30 giorni</option><option value={90}>90 giorni</option>
            </select>
          </label>
          {admin && (
            <button onClick={() => run.mutate()} disabled={run.isPending} className="rounded-lg bg-sky-600 px-3 py-1 text-sm text-white disabled:opacity-50">
              {run.isPending ? "Avvio…" : "Analizza ora"}
            </button>
          )}
        </div>
      </div>
      {msg && <p className="text-sm text-neutral-600 dark:text-neutral-300">{msg}</p>}
      {isLoading && <p className="text-sm text-neutral-500">Caricamento…</p>}
      {error && <p className="text-sm text-red-700">{(error as Error).message}</p>}
      {data && (
        <>
          <Tabella titolo="Gare" righe={data.gare} vuoto="Nessuna gara evidenziata in questo periodo." />
          <Tabella titolo="Avvisi (pre-gare e manifestazioni di interesse)" righe={data.avvisi} vuoto="Nessun avviso evidenziato in questo periodo." />
          <p className="text-xs text-neutral-500">
            Evidenziate = nel perimetro dei servizi e con una categoria. Non mostrate: {data.scadute} procedure già scadute (saltate), {data.esiti} esiti di
            aggiudicazione e {data.non_evidenziate} avvisi fuori perimetro, ricevuti dalla fonte nello stesso periodo.
          </p>
        </>
      )}
    </div>
  );
}
