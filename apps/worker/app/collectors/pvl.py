"""ANAC "Piattaforma di Pubblicità a Valore Legale" (PVL): the national DAILY source.

Since 1 January 2024 every Italian procurement is published with legal value through the PVL of ANAC
(D.Lgs. 36/2023 art. 27, ANAC resolution 263/2023): tenders ("bandi"), notices ("avvisi": prior information,
market consultations / expressions of interest) and results ("esiti"), about 160 notices a day, each with its CIG,
buyer, object, amount, deadline and a link to the documents. Unlike the OCDS bulk dumps (monthly, irregular, behind an
F5 WAF) the PVL has a search by publication date and CPV, so a daily run asks only for what is new.

Access path: the portal's own advanced search, a JSON GET found by reading the traffic of the site (it is NOT documented by
ANAC, so it can change; the run then fails visibly in the "Nazionali" tab instead of silently finding nothing):

    GET https://pubblicitalegale.anticorruzione.it/api/v0/avvisi-full-text-specializzata
        page=0 & pageSize=100 & dataPubblicazioneStart=GG/MM/AAAA & dataPubblicazioneEnd=GG/MM/AAAA
        & cpv=<comma separated prefixes of 3-8 digits> & sortField=dataPubblicazione & sortDirection=desc & operatore=AND
    -> {"content": [notice...], "count": N}

Notice fields used (all optional, read defensively): idAvviso, tipologia, dataPubblicazione, dataScadenza and
templates[0].template with ``metadata`` (titolo, descrizione) and ``sections`` (SEZ. A buyer, SEZ. B documents, SEZ. C
object and lots: cig, valore_complessivo_stimato, valore_offerta_vincente, luogo_nuts, termine_invito...).

Two CPV groups are asked for separately. The strict one (public lighting proper) is already in scope; the broad one (energy
efficiency and services, electrical, thermal and photovoltaic works) is kept only when the text names one of the services of the
catalog (public lighting, energy efficiency of public buildings, photovoltaic...).
"""
from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any, ClassVar
from urllib.parse import urlencode

import httpx
from app.collectors.base import BaseCollector, CollectorResult, RawRecordDraft
from parsing_rules import is_in_lighting_perimeter
from shared_models import RawRecord
from shared_models.services import mentions_any_service
from sqlalchemy.ext.asyncio import AsyncSession

PVL_BASE = "https://pubblicitalegale.anticorruzione.it"
SEARCH_PATH = "/api/v0/avvisi-full-text-specializzata"

# CPV prefixes (3-8 digits). Strict: public lighting, already in scope. Broad: energy efficiency, energy services, electrical,
# thermal and photovoltaic works, to be confirmed by the text (one of the services of the catalog must be named: the
# energy efficiency of public buildings is monitored too).
STRICT_CPV = ["50232", "45316100", "45316110", "31527", "34928510", "34993", "31518200", "31520", "31521"]
BROAD_CPV = ["71314", "65320", "71323", "45310", "45321", "45331", "45454", "09331", "09332", "45261215"]

PAGE_SIZE = 100
MAX_PAGES = 40
CPV_PER_CALL = 12
PAUSE_S = 0.7
WINDOW_DAYS = 3  # daily run with an overlap: a notice published late or a missed day is still caught (records are deduplicated)

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; MonitorIlluminazione/1.0; ricerca di avvisi pubblici)",
    "Accept": "application/json",
    "Accept-Language": "it-IT,it;q=0.9",
}

# tipologia -> (atto_tipo as the rules know it, URL segment). None: not an opportunity (contract changes, extensions).
TIPOLOGIA: dict[str, tuple[str | None, str]] = {
    "INDAGINI_DI_MERCATO_SOTTO_SOGLIA": ("indagine_mercato", "avvisi"),
    "CONSULTAZIONI_PRELIMINARI_DI_MERCATO": ("manifestazione_interesse", "avvisi"),
    "AVVISI_DI_PREINFORMAZIONE": ("avviso_preinformazione", "avvisi"),
    "BANDI": ("bando_gara", "bandi"),
    "RISULTATI": ("esito", "esiti"),
    "MODIFICHE_CONTRATTUALI": (None, "avvisi"),
    "AVVISI_DI_PROROGA": (None, "avvisi"),
}


def _text(v: Any) -> str | None:
    if isinstance(v, str):
        return v.strip() or None
    if isinstance(v, list) and v:
        return _text(v[0])
    return None


def _num(v: Any) -> float | None:
    try:
        return float(v) if v is not None and v != "" else None
    except (TypeError, ValueError):
        return None


def _date(v: Any) -> datetime | None:
    s = _text(v)
    if not s:
        return None
    try:
        return datetime.fromisoformat(s[:10]).replace(tzinfo=UTC)
    except ValueError:
        return None


def _sections(template: dict) -> dict[str, dict]:
    """The sections of the notice by their letter ("A", "B", "C"): their name starts with "SEZ. X"."""
    out: dict[str, dict] = {}
    for sec in template.get("sections") or []:
        name = str(sec.get("name") or "")
        if name.upper().startswith("SEZ. ") and len(name) > 5:
            out[name[5].upper()] = sec
    return out


def parse_notice(n: dict[str, Any]) -> dict[str, Any] | None:
    """The fields of one notice, or None when it is not an opportunity or has no id (pure, tested)."""
    atto, segment = TIPOLOGIA.get(str(n.get("tipologia") or ""), ("altro", "avvisi"))
    notice_id = _text(n.get("idAvviso"))
    if atto is None or not notice_id:
        return None
    templates = n.get("templates") or [{}]
    template = (templates[0] or {}).get("template") or {}
    meta = template.get("metadata") or {}
    secs = _sections(template)
    fields_a = (secs.get("A") or {}).get("fields") or {}
    sa = (fields_a.get("soggetti_sa") or [{}])
    ente = _text((sa[0] or {}).get("denominazione_amministrazione")) if isinstance(sa, list) and sa else None
    items = (secs.get("C") or {}).get("items") or []
    items = [i for i in items if isinstance(i, dict)]
    cigs = [c for c in (_text(i.get("cig")) for i in items) if c]
    estimated = [x for x in (_num(i.get("valore_complessivo_stimato")) for i in items) if x is not None]
    won = [x for x in (_num(i.get("valore_offerta_vincente")) for i in items) if x is not None]
    nuts = next((t for t in (_text(i.get("luogo_nuts")) for i in items) if t), None)
    deadline = _date(n.get("dataScadenza")) or next(
        (d for d in (_date(i.get("termine_invito")) or _date(i.get("termine_ricezione_offerte")) for i in items) if d), None
    )
    docs = _text(((secs.get("B") or {}).get("fields") or {}).get("documenti_di_gara_link")) or next(
        (t for t in (_text(i.get("documenti_di_gara_link")) for i in items) if t), None
    )
    title = _text(meta.get("titolo")) or next((t for t in (_text(i.get("descrizione")) for i in items) if t), None)
    return {
        "id": notice_id, "segment": segment, "atto_tipo": atto, "tipologia": n.get("tipologia"),
        "title": title or "Avviso ANAC senza titolo", "descrizione": _text(meta.get("descrizione")),
        "ente": ente, "cig": cigs[0] if cigs else None, "cigs": cigs[:10],
        "importo": (sum(won) if atto == "esito" and won else (sum(estimated) if estimated else None)),
        "pubblicazione": _date(n.get("dataPubblicazione")), "scadenza": deadline, "nuts": nuts, "documenti": docs,
    }


def draft_from_notice(n: dict[str, Any], *, prevalidated: bool) -> RawRecordDraft | None:
    p = parse_notice(n)
    if p is None:
        return None
    body = [f"Ente: {p['ente']}"] if p["ente"] else []
    if p["descrizione"]:
        body.append(p["descrizione"][:1500])
    if p["cig"]:
        body.append(f"CIG: {p['cig']}")
    if p["atto_tipo"] == "esito":
        body.append("Tipo avviso: esito di aggiudicazione")
    if p["documenti"]:
        body.append(f"Documenti: {p['documenti']}")
    return RawRecordDraft(
        raw_url=f"{PVL_BASE}/{p['segment']}/{p['id']}",
        raw_title=p["title"],
        raw_body="; ".join(body) or None,
        raw_html=None,
        raw_date=p["pubblicazione"],
        extracted={
            "ente": p["ente"], "cig": p["cig"], "importo": p["importo"],
            "scadenza": p["scadenza"].date().isoformat() if p["scadenza"] else None,
            "atto_tipo": p["atto_tipo"], "tipologia": p["tipologia"], "nuts": p["nuts"],
            "documenti": p["documenti"], "extracted_by": "pvl-api-direct", "perimeter_prevalidated": prevalidated,
        },
    )


def is_expired(extracted: dict[str, Any], today: datetime | None = None) -> bool:
    """A notice whose deadline (ISO date) has already passed: not an opportunity any more, it is not kept. Results
    (esiti) and notices with no deadline are kept: they have none to pass."""
    deadline = extracted.get("scadenza")
    if not deadline or extracted.get("atto_tipo") == "esito":
        return False
    return str(deadline)[:10] < (today or datetime.now(tz=UTC)).date().isoformat()


def search_params(cpv: list[str], start: datetime, end: datetime, page: int) -> str:
    return urlencode({
        "page": page, "pageSize": PAGE_SIZE, "dataPubblicazioneStart": start.strftime("%d/%m/%Y"),
        "dataPubblicazioneEnd": end.strftime("%d/%m/%Y"), "cpv": ",".join(cpv),
        "sortField": "dataPubblicazione", "sortDirection": "desc", "operatore": "AND",
    }, safe=",/")


class PVLCollector(BaseCollector):
    name: ClassVar[str] = "pvl"

    async def _get(self, http: httpx.AsyncClient, query: str) -> dict:
        last: Exception | None = None
        for attempt in range(3):
            try:
                r = await http.get(f"{PVL_BASE}{SEARCH_PATH}?{query}")
                r.raise_for_status()
                data = r.json()
                if not isinstance(data, dict) or "content" not in data:
                    raise ValueError("risposta senza «content»: il formato della PVL è cambiato?")
                return data
            except (httpx.HTTPError, ValueError) as exc:
                last = exc
                await asyncio.sleep(2 * (attempt + 1))
        raise RuntimeError(f"PVL non raggiungibile o formato cambiato: {last}")

    async def _search(self, http: httpx.AsyncClient, cpv: list[str], start: datetime, end: datetime) -> list[dict]:
        found: list[dict] = []
        for i in range(0, len(cpv), CPV_PER_CALL):
            for page in range(MAX_PAGES):
                data = await self._get(http, search_params(cpv[i:i + CPV_PER_CALL], start, end, page))
                rows = data.get("content") or []
                found += [r for r in rows if isinstance(r, dict)]
                if not rows or (page + 1) * PAGE_SIZE >= int(data.get("count") or 0):
                    break
                await asyncio.sleep(PAUSE_S)
        return found

    async def fetch(self, *, since: datetime | None = None) -> list[RawRecordDraft]:
        end = datetime.now(tz=UTC)
        start = since or (end - timedelta(days=WINDOW_DAYS))
        drafts: list[RawRecordDraft] = []
        seen: set[str] = set()
        async with httpx.AsyncClient(timeout=self.timeout, headers=HEADERS, follow_redirects=True) as http:
            for group, prevalidated in ((STRICT_CPV, True), (BROAD_CPV, False)):
                for notice in await self._search(http, group, start, end):
                    d = draft_from_notice(notice, prevalidated=prevalidated)
                    if d is not None and not is_expired(d.extracted) and d.raw_url not in seen:
                        seen.add(d.raw_url)
                        drafts.append(d)
        return drafts

    async def persist(self, session: AsyncSession, drafts: list[RawRecordDraft]) -> CollectorResult:
        result = CollectorResult(found=len(drafts))
        seen: set[str] = set()
        for draft in drafts:
            text = " ".join(filter(None, [draft.raw_title, draft.raw_body]))
            if not draft.extracted.get("perimeter_prevalidated") and not (is_in_lighting_perimeter(text) or mentions_any_service(text)):
                continue  # broad CPV (energy, thermal, electrical works...) and none of the services named in the text
            checksum = draft.checksum()
            if checksum in seen:
                result.duplicates_removed += 1
                continue
            seen.add(checksum)
            session.add(RawRecord(
                source_id=self.source_id, raw_title=draft.raw_title, raw_body=draft.raw_body, raw_html=None,
                raw_url=draft.raw_url, raw_date=draft.raw_date or datetime.now(tz=UTC),
                extracted_json=draft.extracted or None, checksum=checksum,
            ))
            result.valid += 1
        return result
