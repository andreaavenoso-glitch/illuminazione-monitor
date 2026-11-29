export type Categoria = "pre_gara" | "manifestazione_interesse" | "gara";

export const CATEGORIA_LABEL: Record<Categoria, string> = {
  pre_gara: "Pre-gare",
  manifestazione_interesse: "Manifestazioni di interesse",
  gara: "Gare",
};

export interface RegionSummary {
  region: string;
  enabled: boolean;
  recipients: string | null;
  last_digest_at: string | null;
  comuni: number;
  ok: number;
  failing: number;
  unchecked: number;
  regional_sites: number;
  pre_gara: number;
  manifestazione_interesse: number;
  gara: number;
  da_notificare: number;
  confermate: number;
  da_verificare: number;
}

export interface RegionComune {
  id: string;
  ente: string;
  provincia: string | null;
  tipo: string | null;
  siti: { ruolo: string; url: string }[];
  stato: "ok" | "failing" | "unchecked";
  last_error: string | null;
  consecutive_failures: number;
  last_scan_at: string | null;
  last_success_at: string | null;
  /** Report of the reading made from the user's PC (portals that refuse the server). */
  pc?: { il: string; stato: "ok" | "non_riconosciuto" | "errore"; pagine: number; sezioni: number; note?: string; errori?: string[] } | null;
  active: boolean;
}

export interface RegionSite {
  id: string;
  nome: string;
  url: string;
  ruolo: string | null;
  active: boolean;
  last_checked_at: string | null;
  scoperto_da: { comuni: string[]; count: number } | null;
  ultimo_run: { status: string; errore: string | null; found: number; at: string } | null;
}

export interface Referente {
  nome: string;
  ruolo: "sindaco" | "assessore" | "responsabile_tecnico" | "rup" | "ente";
  qualifica: string | null;
  email: string | null;
  telefono: string | null;
  fonte_url: string;
  citazione: string | null;
  stato: "verificato" | "da_confermare";
  verified_at: string;
  data_fonte?: string | null;
  elezione_data?: string | null;
  motivo?: string | null;
}

export interface ReferentiSintesi {
  affidabilita_pct: number;
  etichetta: "certo" | "probabile" | "ipotetico";
  azione: string;
  stampa_url: string;
}

export const RUOLO_LABEL: Record<Referente["ruolo"], string> = {
  sindaco: "Sindaco",
  assessore: "Assessore",
  responsabile_tecnico: "Responsabile tecnico",
  rup: "RUP",
  ente: "PEC ente",
};

export interface PassoChecklist {
  n: number;
  passo: string;
  ok: boolean;
  urls: string[];
  nota: string;
}

export interface RicercaReferenti {
  metodo: string;
  passi: PassoChecklist[];
  passi_ok: number;
  lacune: string[];
  stampa: string | null;
  elezione_data: string | null;
  mandato_scadenza: string | null;
  eseguita_il: string;
}

export interface AnalisiDocumenti {
  documenti: { url: string; nome: string; caratteri: number; letto: boolean; livello?: number }[];
  profondita?: "base" | "approfondita";
  campi: Record<string, { valore: string | number | string[]; fonte: string; contesto: string }>;
  eseguita_il: string;
}

export interface LavorazioneRecord {
  stato: "selezionata" | "scartata";
  note: string | null;
  decisa_il: string;
  email_il: string | null;
  sintesi_il: string | null;
}

/** The signals a pre-gara can carry (what the e-mail says it is about). */
export const PREGARA_LABEL: Record<string, string> = {
  delibera: "Delibera",
  impegno_spesa: "Impegno di spesa",
  mandato_verificatore: "Mandato al verificatore",
  consulenza: "Società di consulenza",
  manutenzione: "Manutenzione impianti",
};

export interface RegionRecord {
  id: string;
  categoria: Categoria;
  ente: string;
  descrizione: string | null;
  link: string;
  scadenza: string | null;
  stato: string;
  first_seen_at: string;
  notificato: boolean;
  score: number | null;
  scaduto: boolean;
  confermato?: boolean;
  verifica_nota?: string | null;
  data_non_verificata?: boolean;
  servizi: string[];
  referenti: Referente[];
  referenti_sintesi?: ReferentiSintesi;
  ricerca?: RicercaReferenti | null;
  analisi?: AnalisiDocumenti | null;
  lavorazione?: LavorazioneRecord | null;
  pregara_tipi?: string[];
  riclassificato?: boolean;
}

export const SERVIZIO_LABEL: Record<string, string> = {
  illuminazione_pubblica: "Illuminazione pubblica",
  illuminazione_artistica: "Illuminazione artistica",
  piste_ciclabili_pedonali: "Piste ciclabili e pedonali",
  semafori: "Semafori",
  videosorveglianza: "Videosorveglianza",
  relamping_edifici: "Edifici pubblici e scuole",
  fotovoltaico_cer: "Fotovoltaico e CER",
  ricarica_ev: "Ricarica EV",
  connettivita_5g: "5G e telecomunicazioni",
  digital_advertising: "Digital advertising",
  smart_city: "Smart city",
};

export interface RecordDaVerificare {
  id: string;
  categoria: Categoria;
  ente: string;
  descrizione: string;
  link: string;
  first_seen_at: string | null;
  verificato: boolean;
  nota?: string | null;
  scadenza?: string | null;
  servizi: string[];
}

export interface ReferentiRiga {
  ente: string;
  sindaco: Referente[];
  assessore: Referente[];
  tecnico: Referente[];
  pec: string | null;
  affidabilita_pct: number;
  etichetta: "certo" | "probabile" | "ipotetico";
  azione: string;
  stampa_url: string;
  cercato: boolean;
  passi_ok: number | null;
  mandato_scadenza: string | null;
}

export interface RegionDetail {
  scadute_nascoste: number;
  referenti_comuni?: ReferentiRiga[];
  da_verificare: RecordDaVerificare[];
  ultimo_scan: { status: string; errore: string | null; at: string; trovati: number } | null;
  region: string;
  enabled: boolean;
  recipients: string | null;
  last_digest_at: string | null;
  comuni: RegionComune[];
  siti_regionali: RegionSite[];
  records: RegionRecord[];
}

export interface Level1Source {
  id: string;
  nome: string;
  url: string;
  active: boolean;
  affidabilita: number;
  last_checked_at: string | null;
  raw_7gg: number;
  raw_24h: number;
  ultimo_run: { status: string; found: number; valid: number; errore: string | null; at: string } | null;
}

export interface Level1Novita {
  titolo: string | null;
  url: string;
  fonte: string | null;
  ente: string | null;
  tipo: string | null;
  cig: string | null;
  scadenza: string | null;
  regione: string | null;
  pubblicato: string | null;
}

export interface Level1Procedura {
  id: string | null;
  titolo: string | null;
  ente: string | null;
  regione: string | null;
  cig: string | null;
  importo: number | null;
  scadenza: string | null;
  pubblicato: string | null;
  url: string;
  priorita: string | null;
  categoria: "gara" | "pre_gara" | "manifestazione_interesse";
  stato: "aperto" | "da_verificare" | "scaduto" | null;
}

export interface Level1Run {
  stato: "running" | "success" | "partial" | "failed" | string;
  inizio: string;
  fine: string | null;
  trovati: number;
  validi: number;
  errore: string | null;
}

export interface Level1Procedure {
  runs: Level1Run[];
  fonte: { id: string; nome: string; url: string };
  giorni: number;
  gare: Level1Procedura[];
  avvisi: Level1Procedura[];
  esiti: number;
  non_evidenziate: number;
  scadute: number;
}

export interface Level1Overview {
  fonti: Level1Source[];
  record_assegnati_a_regione: number;
  record_senza_regione: number;
  novita_24h: Level1Novita[];
  esecuzione: string;
}

export interface StoricoOverview {
  raccolte: {
    id: string; regione: string; iniziata: string; finita: string | null; stato: string; comuni: number; letti: number;
    errori: number; record: number; costo_usd: number; origine: string;
  }[];
  nazionali: { fonte: string; iniziata: string; finita: string | null; stato: string; trovati: number; validi: number; errore: string | null }[];
}

export const STATO_LABEL = { ok: "raggiungibile", failing: "non raggiungibile", unchecked: "non verificato" } as const;
export const STATO_CLASS = {
  ok: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  failing: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  unchecked: "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300",
} as const;

export interface ScanItemView {
  ente: string;
  status: "queued" | "running" | "done" | "error" | "skipped" | "interrupted";
  started_at: string | null;
  ended_at: string | null;
  duration_s: number | null;
  pages_read: number;
  pages_skipped: number;
  claude_calls: number;
  claude_errors: number;
  cost_usd: number | null;
  records_found: number;
  deepest: number;
  stopped_by: string | null;
  error: string | null;
}

export interface ScanRunView {
  id: string;
  region: string | null;
  status: "running" | "done" | "failed" | "interrupted" | "stopped";
  started_at: string;
  ended_at: string | null;
  elapsed_s: number;
  eta_s: number | null;
  total: number;
  done: number;
  running: number;
  interrupted: number;
  errors: number;
  queued: number;
  limit: number | null;
  error: string | null;
  cost_usd: number | null;
  claude: { status: "unused" | "ok" | "down" | "rules"; error: string | null; calls: number; call_errors: number };
  items: ScanItemView[];
}
