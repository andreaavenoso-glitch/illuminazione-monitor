"""Banco di prova dei criteri di ricerca su un elenco di gare (CSV di un servizio di segnalazione, separatore «§»).

Dice quante gare dell'elenco i nostri filtri considerano di interesse, per quale servizio e con quale parola, e le mostra:
serve a vedere cosa troviamo e cosa no su una giornata vera, e a misurare ogni miglioria (parole, filtri) sullo stesso elenco.

    python -m infra.scripts.prova_csv --file 2026-11-27_gare.csv
    python -m infra.scripts.prova_csv --file 2026-11-27_gare.csv --tutte      # anche le righe non di interesse

Colonne lette: Codice bando, Tipo bando, Ente, Regione, Complessivo, Scadenza, Descrizione lavori.
"""
from __future__ import annotations

import argparse
import csv
import io
import re
from collections import Counter
from pathlib import Path

CORE = {"illuminazione_pubblica", "illuminazione_artistica", "piste_ciclabili_pedonali", "semafori"}


def leggi(path: str | Path) -> list[dict[str, str]]:
    txt = Path(path).read_bytes().decode("utf-8-sig", errors="replace")
    sep = "§" if "§" in txt.splitlines()[0] else (";" if txt.splitlines()[0].count(";") > txt.splitlines()[0].count(",") else ",")
    return list(csv.DictReader(io.StringIO(txt), delimiter=sep))


def servizi_toccati(testo: str) -> list[tuple[str, str]]:
    """[(servizio, parola)] per ogni servizio configurato la cui parola compare nel testo (la prima)."""
    from shared_models import services as S

    low = testo.lower()
    out = []
    for sv in S.SERVICES:
        for k in sv.keywords:
            if re.search(r"(?<!\w)" + re.escape(k) + r"(?!\w)", low):
                out.append((sv.key, k))
                break
    return out


def analizza(rows: list[dict[str, str]]) -> dict:
    """Per ogni riga: servizi toccati, perimetro dell'illuminazione pubblica; e i conteggi (funzione pura, provata)."""
    from parsing_rules import is_in_lighting_perimeter

    flagged = []
    for r in rows:
        desc = r.get("Descrizione lavori", "")
        sv = servizi_toccati(desc)
        per = bool(is_in_lighting_perimeter(desc))
        if sv or per:
            flagged.append({"codice": r.get("Codice bando"), "tipo": r.get("Tipo bando"), "ente": (r.get("Ente") or "")[:50],
                            "regione": r.get("Regione"), "importo": r.get("Complessivo"), "scadenza": r.get("Scadenza"),
                            "descrizione": desc, "servizi": sv, "perimetro": per,
                            "nucleo": per or any(k in CORE for k, _ in sv)})
    return {
        "totale": len(rows), "di_interesse": len(flagged), "nucleo": sum(f["nucleo"] for f in flagged),
        "per_servizio": dict(Counter(k for f in flagged for k, _ in f["servizi"])),
        "per_tipo_bando": dict(Counter(r.get("Tipo bando") for r in rows)),
        "righe": flagged,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--file", required=True)
    a = ap.parse_args()
    res = analizza(leggi(a.file))
    print(f"{res['totale']} gare nell'elenco: {res['di_interesse']} toccano un servizio, di cui {res['nucleo']} sono illuminazione/semafori (il nucleo).")
    print("per servizio:", res["per_servizio"])
    for f in sorted(res["righe"], key=lambda x: not x["nucleo"]):
        print(f"\n{'★' if f['nucleo'] else '·'} [{f['codice']}] {f['tipo']} | {f['regione']} | {f['ente']} | {f['importo']} | scad {f['scadenza']}")
        print("   ", f["descrizione"][:200])
        print("    servizi:", f["servizi"], "| perimetro illuminazione pubblica:", f["perimetro"])


if __name__ == "__main__":
    main()
