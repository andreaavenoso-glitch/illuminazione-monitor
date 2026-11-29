"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { getUser, hasRole } from "@/lib/auth";
import { Level1Fonte } from "@/components/Level1Fonte";
import type { Level1Overview } from "@/lib/regions";

function fmt(d: string | null): string {
  return d ? new Date(d).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "—";
}
function fmtDay(d: string | null): string {
  return d ? new Date(d).toLocaleDateString("it-IT") : "—";
}

const TIPO: Record<string, { label: string; cls: string }> = {
  avviso_preinformazione: { label: "Pre-gara", cls: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200" },
  indagine_mercato: { label: "Manifestazione di interesse", cls: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200" },
  manifestazione_interesse: { label: "Manifestazione di interesse", cls: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200" },
  bando_gara: { label: "Gara", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
  esito: { label: "Esito", cls: "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300" },
};

export default function Level1Page() {
  const qc = useQueryClient();
  const admin = hasRole(getUser(), "admin");
  const [msg, setMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<string>("panoramica");
  const { data, isLoading } = useQuery({
    queryKey: ["level1"],
    queryFn: () => api.get<Level1Overview>("/level1"),
    refetchInterval: 30000,
  });
  const runAll = useMutation({
    mutationFn: async () => {
      const ids = (data?.fonti ?? []).filter((s) => s.active).map((s) => s.id);
      for (const id of ids) await api.post(`/admin/retry-source/${id}`);
      return ids.length;
    },
    onSuccess: (n) => {
      setMsg(`Analisi avviata su ${n} fonti nazionali: i risultati compaiono qui sotto entro pochi minuti.`);
      setTimeout(() => qc.invalidateQueries({ queryKey: ["level1"] }), 20000);
    },
    onError: (e: Error) => setMsg(`Errore: ${e.message}`),
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Portali nazionali — analisi giornaliera</h1>
          <p className="mt-1 max-w-3xl text-sm text-neutral-500">
            È la prima fase: ogni giorno le fonti nazionali (Pubblicità Legale ANAC, TED, Consip) vengono interrogate per
            illuminazione pubblica e finanza di progetto. Ciò che trovano viene assegnato a una regione (dal codice NUTS o
            dall&apos;ente) e compare nel suo riquadro. Esecuzione: {data?.esecuzione ?? "ogni giorno alle 05:00"}.
          </p>
        </div>
        {admin && (
          <button onClick={() => runAll.mutate()} disabled={runAll.isPending || !data}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm text-white disabled:opacity-50">
            {runAll.isPending ? "Avvio…" : "Analizza ora"}
          </button>
        )}
      </header>
      {msg && <p className="text-sm text-neutral-600 dark:text-neutral-300">{msg}</p>}
      {isLoading && <p className="text-sm text-neutral-500">Caricamento…</p>}
      {data && (
        <div className="flex flex-wrap gap-1 border-b border-neutral-200 pb-2 dark:border-neutral-800">
          {[{ id: "panoramica", nome: "Panoramica", n: data.novita_24h.length }, ...data.fonti.map((f) => ({ id: f.id, nome: f.nome, n: f.raw_24h }))].map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${tab === t.id ? "bg-brand-50 font-medium text-brand-700 dark:bg-brand-900/40 dark:text-brand-200" : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"}`}>
              {t.nome}
              {t.n > 0 && <span className="ml-1.5 rounded-full bg-sky-100 px-1.5 text-xs text-sky-800 dark:bg-sky-950 dark:text-sky-200" title="nuovi nelle ultime 24 ore">{t.n}</span>}
            </button>
          ))}
        </div>
      )}
      {data && tab !== "panoramica" && data.fonti.find((f) => f.id === tab) && <Level1Fonte key={tab} fonte={data.fonti.find((f) => f.id === tab)!} />}
      {data && tab === "panoramica" && (
        <>
          <p className="text-sm">
            Record assegnati a una regione (ultimi 60 giorni): <b>{data.record_assegnati_a_regione}</b> · senza regione
            (da assegnare): <b className={data.record_senza_regione > 0 ? "text-amber-700" : ""}>{data.record_senza_regione}</b>
          </p>

          <section>
            <h2 className="mb-2 text-sm font-semibold text-neutral-600 dark:text-neutral-300">
              Novità delle ultime 24 ore ({data.novita_24h.length})
            </h2>
            {data.novita_24h.length === 0 ? (
              <p className="text-sm text-neutral-500">
                Nessuna novità nelle ultime 24 ore. Se le fonti qui sotto risultano «mai eseguito» o in errore, premi «Analizza ora».
              </p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-neutral-500">
                  <tr><th className="py-1">Tipo</th><th>Ente</th><th>Oggetto</th><th>Regione</th><th>Scadenza</th><th>Fonte</th></tr>
                </thead>
                <tbody>
                  {data.novita_24h.map((n, i) => {
                    const t = TIPO[n.tipo ?? ""] ?? { label: n.tipo ?? "Avviso", cls: "bg-neutral-100 text-neutral-600" };
                    return (
                      <tr key={`${n.url}-${i}`} className="border-t align-top dark:border-neutral-800">
                        <td className="py-1.5"><span className={`rounded-full px-2 py-0.5 text-xs ${t.cls}`}>{t.label}</span></td>
                        <td>{n.ente ?? "—"}</td>
                        <td className="max-w-xl">
                          <a href={n.url} target="_blank" rel="noreferrer" className="underline">{n.titolo ?? n.url}</a>
                          {n.cig && <span className="ml-1 text-xs text-neutral-500">CIG {n.cig}</span>}
                        </td>
                        <td>{n.regione ?? <span className="text-amber-700">da assegnare</span>}</td>
                        <td>{fmtDay(n.scadenza)}</td>
                        <td className="text-xs text-neutral-500">{n.fonte}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold text-neutral-600 dark:text-neutral-300">Fonti</h2>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-neutral-500">
                <tr><th className="py-1">Fonte</th><th>Ultimo run</th><th>Trovati / validi</th><th>Nuovi 24 h</th><th>Righe grezze 7 gg</th><th>Affidabilità</th></tr>
              </thead>
              <tbody>
                {data.fonti.map((s) => (
                  <tr key={s.id} className="border-t align-top dark:border-neutral-800">
                    <td className="py-1.5"><a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.nome}</a></td>
                    <td>
                      {s.ultimo_run == null ? "mai eseguito" : (
                        <>
                          <span className={s.ultimo_run.status === "failed" ? "text-red-700" : s.ultimo_run.status === "partial" ? "text-amber-700" : "text-emerald-700"}>
                            {s.ultimo_run.status}
                          </span>{" "}
                          <span className="text-xs text-neutral-500">{fmt(s.ultimo_run.at)}</span>
                          {s.ultimo_run.errore && <div className="max-w-md break-words text-xs text-red-700">{s.ultimo_run.errore.slice(0, 160)}</div>}
                        </>
                      )}
                    </td>
                    <td>{s.ultimo_run ? `${s.ultimo_run.found} / ${s.ultimo_run.valid}` : "—"}</td>
                    <td>{s.raw_24h}</td>
                    <td>{s.raw_7gg}</td>
                    <td>{Math.round(s.affidabilita * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
