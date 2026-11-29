"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { api } from "@/lib/api";
import { getUser, hasRole } from "@/lib/auth";
import { EmailDraftBox, type EmailDraft } from "@/components/EmailDraftBox";
import { KpiTile, StackedBar } from "@/components/ui";
import type { Level1Procedura, Level1Procedure, Level1Run, Level1Source } from "@/lib/regions";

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

function Tabella({
  titolo, righe, vuoto, bozza, onEmail, onChange, copied, onCopied, onCopyError, onClose, busy,
}: {
  titolo: string; righe: Level1Procedura[]; vuoto: string; bozza: { id: string; draft: EmailDraft } | null;
  onEmail: (r: Level1Procedura) => void; onChange: (d: EmailDraft) => void; copied: boolean; onCopied: () => void;
  onCopyError: () => void; onClose: () => void; busy: string | null;
}) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-neutral-600 dark:text-neutral-300">{titolo} ({righe.length})</h3>
      {righe.length === 0 ? <p className="text-sm text-neutral-500">{vuoto}</p> : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-neutral-500">
            <tr><th className="py-1">Stato</th><th>Ente</th><th>Oggetto</th><th>Regione</th><th>Importo</th><th>Scadenza</th><th>Pubblicato</th><th></th></tr>
          </thead>
          <tbody>
            {righe.map((r, i) => {
              const st = STATO[r.stato ?? "da_verificare"];
              const left = daysLeft(r.scadenza);
              return (
                <Fragment key={`${r.url}-${i}`}>
                  <tr className="border-t align-top dark:border-neutral-800">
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
                    <td>
                      <button type="button" disabled={!r.id || busy === r.id} onClick={() => onEmail(r)}
                        title={r.id ? "Prepara l'e-mail di segnalazione" : "In attesa di normalizzazione: disponibile tra poco"}
                        className="rounded-lg border px-2 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800">
                        {busy === r.id ? "…" : "E-mail"}
                      </button>
                    </td>
                  </tr>
                  {bozza && bozza.id === r.id && (
                    <tr><td colSpan={8}>
                      <EmailDraftBox draft={bozza.draft} onChange={onChange} copied={copied} onCopied={onCopied} onCopyError={onCopyError} onClose={onClose} />
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
const hhmm = (d: string | null) => (d ? new Date(d).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "—");

const RUN: Record<string, { label: string; bar: string; text: string }> = {
  running: { label: "Analisi in corso", bar: "bg-sky-500 animate-pulse", text: "text-sky-700" },
  success: { label: "Analisi conclusa", bar: "bg-emerald-500", text: "text-emerald-700" },
  partial: { label: "Analisi conclusa senza risultati", bar: "bg-amber-500", text: "text-amber-700" },
  failed: { label: "Analisi in errore", bar: "bg-red-500", text: "text-red-700" },
};

/** The state of the analysis of this portal: the last run as a bar, and the last runs as a strip of squares. */
function StatoAnalisi({ runs }: { runs: Level1Run[] }) {
  const last = runs[0];
  if (!last) {
    return (
      <section className="card p-4 text-sm">
        <b>Mai analizzato.</b> <span className="text-neutral-500">Premi «Analizza ora»; l&apos;analisi automatica parte ogni giorno alle 05:00.</span>
      </section>
    );
  }
  const st = RUN[last.stato] ?? RUN.partial;
  const dur = last.fine ? (new Date(last.fine).getTime() - new Date(last.inizio).getTime()) / 1000 : null;
  return (
    <section className="card space-y-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span><b className={st.text}>{st.label}</b> · {last.trovati} trovati · {last.validi} validi</span>
        <span className="text-xs text-neutral-500">
          iniziata alle {hhmm(last.inizio)}{dur != null && <> · durata {clock(dur)} · finita alle {hhmm(last.fine)}</>} · il {day(last.inizio)}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"><div className={`h-full w-full ${st.bar}`} /></div>
      {last.errore && <p className="break-words text-xs text-red-700">{last.errore.slice(0, 240)}</p>}
      {runs.length > 1 && (
        <div className="flex items-center gap-1 pt-1 text-[11px] text-neutral-500">
          ultime analisi:
          {[...runs].reverse().map((r, i) => (
            <span key={i} className={`inline-block h-3 w-3 rounded-sm ${(RUN[r.stato] ?? RUN.partial).bar.replace(" animate-pulse", "")}`}
              title={`${new Date(r.inizio).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}: ${(RUN[r.stato] ?? RUN.partial).label}, ${r.trovati} trovati / ${r.validi} validi`} />
          ))}
        </div>
      )}
    </section>
  );
}

/** Gare / avvisi / non gare of this portal: tiles and one bar, as in the regions. */
function Riepilogo({ data }: { data: Level1Procedure }) {
  const pre = data.avvisi.filter((r) => r.categoria === "pre_gara").length;
  const mi = data.avvisi.filter((r) => r.categoria === "manifestazione_interesse").length;
  const aperte = data.gare.filter((r) => r.stato === "aperto").length;
  const nonGare = data.scadute + data.esiti + data.non_evidenziate;
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Gare" value={data.gare.length} icon="flag" tone="emerald" hint={`${aperte} con scadenza confermata`} />
        <KpiTile label="Pre-gare" value={pre} icon="bolt" tone="sky" />
        <KpiTile label="Manifestazioni di interesse" value={mi} icon="hand" tone="violet" />
        <KpiTile label="Non gare" value={nonGare} icon="alert" tone="neutral" hint={`${data.scadute} scadute · ${data.esiti} esiti · ${data.non_evidenziate} fuori perimetro`} />
      </div>
      <StackedBar height="h-3" empty="Nulla ricevuto dalla fonte in questo periodo" parts={[
        { label: "Gare", value: data.gare.length, tone: "emerald" },
        { label: "Pre-gare", value: pre, tone: "sky" },
        { label: "Manifestazioni di interesse", value: mi, tone: "violet" },
        { label: "Scadute (saltate)", value: data.scadute, tone: "neutral" },
        { label: "Esiti", value: data.esiti, tone: "brand" },
        { label: "Fuori perimetro", value: data.non_evidenziate, tone: "amber" },
      ]} />
      <p className="text-[11px] text-neutral-500">
        La barra mostra tutto ciò che il portale ha dato nel periodo: gare (verde), pre-gare (azzurro), manifestazioni (viola),
        poi le «non gare»: scadute (grigio), esiti (indaco), fuori perimetro (ambra).
      </p>
    </section>
  );
}

/** One tab of the "Nazionali" section: the procedures a national portal gave, split in Gare and Avvisi. */
export function Level1Fonte({ fonte }: { fonte: Level1Source }) {
  const qc = useQueryClient();
  const admin = hasRole(getUser(), "admin");
  const [giorni, setGiorni] = useState(30);
  const [msg, setMsg] = useState<string | null>(null);
  const [bozza, setBozza] = useState<{ id: string; draft: EmailDraft } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const apriEmail = async (r: Level1Procedura) => {
    if (!r.id) return;
    setBusy(r.id);
    setMsg(null);
    try {
      const d = await api.get<{ oggetto: string; corpo: string }>(`/level1/records/${r.id}/email?fonte=${encodeURIComponent(fonte.nome)}`);
      setBozza({ id: r.id, draft: { id: r.id, ...d } });
      setCopied(false);
    } catch (e) {
      setMsg(`E-mail non generata: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };
  const emailProps = {
    bozza, busy, copied, onEmail: apriEmail, onCopied: () => setCopied(true), onCopyError: () => setMsg("Copia non riuscita: seleziona il testo e copialo a mano."),
    onClose: () => setBozza(null), onChange: (d: EmailDraft) => setBozza((b) => (b ? { ...b, draft: d } : b)),
  };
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
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div>
          <a href={fonte.url} target="_blank" rel="noreferrer" className="font-medium underline">{fonte.nome}</a>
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
      {data && <StatoAnalisi runs={data.runs} />}
      {data && <Riepilogo data={data} />}
      {data && (
        <>
          <Tabella titolo="Gare" righe={data.gare} vuoto="Nessuna gara evidenziata in questo periodo." {...emailProps} />
          <Tabella titolo="Avvisi (pre-gare e manifestazioni di interesse)" righe={data.avvisi} vuoto="Nessun avviso evidenziato in questo periodo." {...emailProps} />
          <p className="text-xs text-neutral-500">
            Evidenziate = nel perimetro dei servizi e con una categoria. Non mostrate: {data.scadute} procedure già scadute (saltate), {data.esiti} esiti di
            aggiudicazione e {data.non_evidenziate} avvisi fuori perimetro, ricevuti dalla fonte nello stesso periodo.
          </p>
        </>
      )}
    </div>
  );
}
