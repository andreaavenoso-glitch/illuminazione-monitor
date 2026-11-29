"""The ANAC legal-publicity platform (PVL) collector: notices in the format of its advanced search."""
import asyncio
from datetime import UTC, datetime

from app.collectors import COLLECTOR_REGISTRY
from app.collectors.pvl import PVLCollector, draft_from_notice, parse_notice, search_params


def notice(tipologia="CONSULTAZIONI_PRELIMINARI_DI_MERCATO", id_="abc-1", **kw):
    return {
        "idAvviso": id_, "tipologia": tipologia, "dataPubblicazione": "2026-11-27T08:00:00.000+00:00",
        "dataScadenza": kw.get("scadenza", "2027-01-15T12:00:00.000+00:00"),
        "templates": [{"template": {
            "metadata": {"titolo": kw.get("titolo", "AVVISO PER MANIFESTAZIONE DI INTERESSE - PUBBLICA ILLUMINAZIONE"), "descrizione": "Proposte di finanza di progetto"},
            "sections": [
                {"name": "SEZ. A - AMMINISTRAZIONE", "fields": {"soggetti_sa": [{"denominazione_amministrazione": "COMUNE DI ARLUNO", "codice_fiscale": "02938070154"}]}},
                {"name": "SEZ. B - DOCUMENTI", "fields": {"documenti_di_gara_link": "https://piattaforma.example/doc"}},
                {"name": "SEZ. C - OGGETTO", "items": [
                    {"descrizione": "Servizio luce", "cig": "BD8029248D", "valore_complessivo_stimato": 100000, "valore_offerta_vincente": 90000, "luogo_nuts": "ITC4C"},
                    {"descrizione": "Lotto 2", "cig": "BD8029249E", "valore_complessivo_stimato": 50000},
                ]},
            ],
        }}],
    }


def test_the_notice_is_read_into_the_fields_of_a_record():
    p = parse_notice(notice())
    assert p["atto_tipo"] == "manifestazione_interesse" and p["segment"] == "avvisi"
    assert p["ente"] == "COMUNE DI ARLUNO" and p["cig"] == "BD8029248D" and p["cigs"] == ["BD8029248D", "BD8029249E"]
    assert p["importo"] == 150000 and p["nuts"] == "ITC4C" and p["documenti"] == "https://piattaforma.example/doc"
    assert p["scadenza"].date().isoformat() == "2027-01-15" and p["pubblicazione"].date().isoformat() == "2026-11-27"


def test_kinds_of_notice_map_to_the_categories_and_urls():
    assert parse_notice(notice("BANDI"))["atto_tipo"] == "bando_gara" and parse_notice(notice("BANDI"))["segment"] == "bandi"
    assert parse_notice(notice("AVVISI_DI_PREINFORMAZIONE"))["atto_tipo"] == "avviso_preinformazione"
    assert parse_notice(notice("INDAGINI_DI_MERCATO_SOTTO_SOGLIA"))["atto_tipo"] == "indagine_mercato"
    res = parse_notice(notice("RISULTATI"))
    assert res["atto_tipo"] == "esito" and res["segment"] == "esiti" and res["importo"] == 90000  # the winning offer, not the estimate
    assert parse_notice(notice("MODIFICHE_CONTRATTUALI")) is None and parse_notice(notice("AVVISI_DI_PROROGA")) is None
    assert parse_notice({"tipologia": "BANDI"}) is None  # no id


def test_a_poor_notice_does_not_break_the_reading():
    p = parse_notice({"idAvviso": "x", "tipologia": "BANDI", "templates": [{}]})
    assert p["title"] == "Avviso ANAC senza titolo" and p["ente"] is None and p["cig"] is None and p["importo"] is None


def test_the_draft_has_the_public_url_the_region_hint_and_the_closing_signal_for_results():
    d = draft_from_notice(notice(id_="u-9"), prevalidated=True)
    assert d.raw_url == "https://pubblicitalegale.anticorruzione.it/avvisi/u-9" and d.extracted["nuts"] == "ITC4C"
    assert d.extracted["perimeter_prevalidated"] is True and d.extracted["scadenza"] == "2027-01-15" and "CIG: BD8029248D" in d.raw_body
    assert "esito di aggiudicazione" in draft_from_notice(notice("RISULTATI"), prevalidated=True).raw_body


def test_the_search_asks_for_a_date_window_and_cpv_prefixes_in_the_format_of_the_portal():
    q = search_params(["50232", "45316110"], datetime(2026, 11, 25, tzinfo=UTC), datetime(2026, 11, 28, tzinfo=UTC), 2)
    assert "page=2" in q and "pageSize=100" in q and "dataPubblicazioneStart=25/11/2026" in q and "dataPubblicazioneEnd=28/11/2026" in q
    assert "cpv=50232,45316110" in q and "sortField=dataPubblicazione" in q and "operatore=AND" in q


def test_the_collector_is_registered_for_the_pvl_platform():
    assert COLLECTOR_REGISTRY["pvl"] is PVLCollector


def _run(coro):
    return asyncio.run(coro)


def test_fetch_pages_through_the_results_and_keeps_each_notice_once(httpx_mock, monkeypatch):
    import app.collectors.pvl as pvl

    monkeypatch.setattr(pvl, "PAUSE_S", 0)
    monkeypatch.setattr(pvl, "PAGE_SIZE", 2)
    page0 = {"content": [notice(id_="a"), notice("BANDI", id_="b")], "count": 3}
    page1 = {"content": [notice(id_="a")], "count": 3}  # a notice returned twice (once per page of an overlapping window)
    empty = {"content": [], "count": 0}
    httpx_mock.add_response(json=page0)
    httpx_mock.add_response(json=page1)
    httpx_mock.add_response(json=empty)  # the broad CPV group
    c = PVLCollector(__import__("uuid").uuid4(), "https://pubblicitalegale.anticorruzione.it")
    drafts = _run(c.fetch())
    assert sorted(d.raw_url.rsplit("/", 1)[-1] for d in drafts) == ["a", "b"]


def test_a_changed_or_unreachable_portal_fails_visibly(httpx_mock, monkeypatch):
    import app.collectors.pvl as pvl

    async def no_sleep(_):
        return None

    monkeypatch.setattr(pvl.asyncio, "sleep", no_sleep)
    httpx_mock.add_response(json={"qualcosa": "di diverso"}, is_reusable=True)
    c = PVLCollector(__import__("uuid").uuid4(), "https://pubblicitalegale.anticorruzione.it")
    res = _run(c.run(session=None))  # the error is reported by run(), not swallowed
    assert res.error and "PVL" in res.error


def test_broad_cpv_notices_are_kept_only_if_the_text_is_about_lighting():
    class S:
        def __init__(self):
            self.added = []

        def add(self, x):
            self.added.append(x)

    c = PVLCollector(__import__("uuid").uuid4(), "https://x")
    lighting = draft_from_notice(notice(id_="l", titolo="SERVIZIO ENERGIA E PUBBLICA ILLUMINAZIONE"), prevalidated=False)
    other = draft_from_notice(notice(id_="o", titolo="CONSULENZA EFFICIENTAMENTO SCUOLE"), prevalidated=False)
    other.raw_body = "Ente: X"
    strict = draft_from_notice(notice(id_="s", titolo="LAVORI"), prevalidated=True)
    s = S()
    res = _run(c.persist(s, [lighting, other, strict]))
    assert res.valid == 2 and {r.raw_url.rsplit("/", 1)[-1] for r in s.added} == {"l", "s"}


def test_a_structured_deadline_from_an_official_portal_counts_as_confirmed():
    from datetime import date

    from shared_models.relevance import record_state, structured_deadline_state

    today = date(2026, 11, 29)
    assert structured_deadline_state("pvl-api-direct", date(2027, 1, 15), today) == "aperto"
    assert structured_deadline_state("ted-api-direct", datetime(2026, 12, 1, tzinfo=UTC), today) == "aperto"
    assert structured_deadline_state("pvl-api-direct", date(2026, 11, 1), today) is None   # already over
    assert structured_deadline_state("pvl-api-direct", None, today) is None                # no deadline given
    assert structured_deadline_state("rules", date(2027, 1, 15), today) is None            # read from a page: to be verified
    # ... and it is what the state of a tender needs to be "open"
    assert record_state("gara", date(2027, 1, 15), None, "https://x", "aperto", today)[0] == "aperto"
    assert record_state("gara", date(2027, 1, 15), None, "https://x", None, today)[0] == "da_verificare"


def test_energy_efficiency_of_public_buildings_is_monitored_too():
    """Broad CPV (thermal, electrical, energy) notices are kept when they name one of the services, e.g. the energy
    efficiency of public buildings, even if the strict lighting perimeter excludes "edifici"."""
    class S:
        def __init__(self):
            self.added = []

        def add(self, x):
            self.added.append(x)

    c = PVLCollector(__import__("uuid").uuid4(), "https://x")
    eff = draft_from_notice(notice("BANDI", id_="e", titolo="LAVORI DI EFFICIENTAMENTO ENERGETICO DELLA PALESTRA COMUNALE"), prevalidated=False)
    eff.raw_body = "Ente: COMUNE DI GHEMME"
    unrelated = draft_from_notice(notice("BANDI", id_="u", titolo="FORNITURA DI CANCELLERIA"), prevalidated=False)
    unrelated.raw_body = "Ente: COMUNE Z"
    s = S()
    res = _run(c.persist(s, [eff, unrelated]))
    assert res.valid == 1 and s.added[0].raw_url.endswith("/e")


def test_ted_asks_for_the_lighting_and_the_energy_groups_and_filters_the_broad_one(httpx_mock):
    from app.collectors.ted_api import TEDCollector

    def n(num, title):
        return {"publication-number": num, "notice-title": {"ita": title}, "buyer-name": {"ita": ["COMUNE DI X"]}, "publication-date": "2026-11-20+01:00"}

    httpx_mock.add_response(json={"notices": [n("1-2026", "Servizio di pubblica illuminazione")]})
    httpx_mock.add_response(json={"notices": [n("2-2026", "Lavori di efficientamento energetico della scuola"), n("3-2026", "Fornitura di cancelleria")]})
    c = TEDCollector(__import__("uuid").uuid4(), "https://api.ted.europa.eu")
    drafts = _run(c.fetch())
    assert [(d.extracted["publication_number"], d.extracted["perimeter_prevalidated"]) for d in drafts] == [("1-2026", True), ("2-2026", False), ("3-2026", False)]

    class S:
        def __init__(self):
            self.added = []

        def add(self, x):
            self.added.append(x)

    s = S()
    res = _run(c.persist(s, drafts))
    assert res.valid == 2 and {r.raw_url.rsplit("/", 2)[-2] for r in s.added} == {"1-2026", "2-2026"}


def test_expired_notices_are_skipped_at_collection():
    from app.collectors.pvl import is_expired

    today = datetime(2026, 11, 29, tzinfo=UTC)
    assert is_expired({"scadenza": "2026-11-20", "atto_tipo": "bando_gara"}, today) is True
    assert is_expired({"scadenza": "2026-11-29", "atto_tipo": "bando_gara"}, today) is False     # expires today: still open
    assert is_expired({"scadenza": "2027-01-15", "atto_tipo": "manifestazione_interesse"}, today) is False
    assert is_expired({"scadenza": None, "atto_tipo": "avviso_preinformazione"}, today) is False  # no deadline: kept
    assert is_expired({"scadenza": "2026-01-01", "atto_tipo": "esito"}, today) is False           # a result has no deadline to pass


def test_fetch_does_not_keep_the_expired_ones(httpx_mock, monkeypatch):
    import app.collectors.pvl as pvl

    monkeypatch.setattr(pvl, "PAUSE_S", 0)
    old = notice(id_="old", scadenza="2020-01-01T12:00:00.000+00:00")
    fresh = notice(id_="new", scadenza="2099-01-01T12:00:00.000+00:00")
    httpx_mock.add_response(json={"content": [old, fresh], "count": 2})
    httpx_mock.add_response(json={"content": [], "count": 0})
    c = PVLCollector(__import__("uuid").uuid4(), "https://pubblicitalegale.anticorruzione.it")
    assert [d.raw_url.rsplit("/", 1)[-1] for d in _run(c.fetch())] == ["new"]


def test_the_email_of_a_national_procedure_carries_cig_amount_and_source():
    from datetime import date

    from app.services.email_template import build_email

    kw = dict(categoria="gara", ente="COMUNE DI CAMOGLI", descrizione="Servizio di illuminazione pubblica", link="https://pvl/bandi/1",
              scadenza=date(2027, 1, 19), visto_il=date(2026, 11, 29), servizi=["illuminazione_pubblica"], provincia="GE", campi=None,
              referenti=[], pec=None, today=date(2026, 11, 29))
    with_data = build_email(**kw, cig="B123456789", importo=6471400, fonte="ANAC Pubblicità Legale")["corpo"]
    assert "CIG: B123456789" in with_data and "Importo: € 6.471.400" in with_data and "Fonte: ANAC Pubblicità Legale" in with_data
    plain = build_email(**kw)["corpo"]
    assert "CIG:" not in plain and "Fonte:" not in plain  # the e-mails of the regions are unchanged
