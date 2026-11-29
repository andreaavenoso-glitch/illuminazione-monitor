"""A real day of notices (27/11/2026, a commercial feed): what our filters take and what they leave."""
from pathlib import Path

from infra.scripts.prova_csv import analizza, leggi, servizi_toccati

FIXTURE = Path(__file__).parent.parent / "fixtures" / "gare_2026-11-27_campione.csv"


def _by_code():
    return {f["codice"]: f for f in analizza(leggi(FIXTURE))["righe"]}


def test_the_four_public_lighting_tenders_of_the_day_are_all_found():
    flagged = _by_code()
    for code in ("18412841", "18413338", "18413063", "18414013"):  # Camogli (PPP), Schivenoglia (PPP proposals), Serracapriola, Augusta
        assert code in flagged and flagged[code]["nucleo"], code


def test_a_generic_conduzione_e_manutenzione_is_not_lighting():
    """It matched helicopter production plants and Milan mechanical plants: not a lighting wording on its own."""
    flagged = _by_code()
    assert "18411012" not in flagged and "18413247" not in flagged
    assert servizi_toccati("Conduzione e manutenzione degli impianti di illuminazione pubblica del comune") != []
    assert servizi_toccati("Conduzione e manutenzione programmata di macchine e impianti produttivi") == []


def test_christmas_lights_contributions_and_other_noise_are_left_out():
    flagged = _by_code()
    for code in ("18412992", "18411265", "18413878", "18413588"):
        assert code not in flagged, code


def test_energy_efficiency_of_buildings_is_an_adjacent_service_not_the_core():
    flagged = _by_code()
    for code in ("18413804", "18411529", "18409925"):
        assert code in flagged and not flagged[code]["nucleo"] and flagged[code]["servizi"][0][0] == "relamping_edifici"


def test_the_summary_counts():
    res = analizza(leggi(FIXTURE))
    assert res["nucleo"] == 4 and res["di_interesse"] >= 9 and res["per_servizio"]["illuminazione_pubblica"] >= 4
