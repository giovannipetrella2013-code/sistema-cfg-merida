#!/usr/bin/env python3
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(r"C:\Users\Ashtroom 2026\.local\share\opencode\tool-output\tool_175562b8c0010IVlgX5VDEeX9Z")
OUT_CSV = ROOT / "db" / "etl" / "importar_consulta_popular.csv"
OUT_JSON = ROOT / "db" / "etl" / "consulta_popular.json"

def main():
    rows = []
    with open(SRC, encoding="utf-8", errors="ignore") as f:
        reader = csv.DictReader(f)
        for row in reader:
            org = row.get("ORGANIZACI\u00d3N") or row.get("ORGANIZACI�N") or row.get("ORGANIZACION") or ""
            rows.append({
                "municipio": row.get("MUNICIPIO","").strip(),
                "consulta": row.get("CONSULTA","").strip(),
                "codigo": row.get("CODIGO","").strip(),
                "nombre_proyecto": row.get("NOMBRE DEL PROYECTO","").strip(),
                "comuna": row.get("COMUNA","").strip(),
                "organizacion": org.strip(),
                "convenio": row.get("CONVENIO","").strip(),
                "rendicion": row.get("RENDICION","").strip(),
                "incidencia": row.get("INCIDENCIA","").strip(),
                "culminado": row.get("CULMINADO","").strip(),
                "digitalizado": row.get("DIGITALIZADO","").strip(),
            })
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)
    with open(OUT_CSV, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()) if rows else [])
        if rows:
            w.writeheader()
            w.writerows(rows)
    print(f"exported {len(rows)} rows")

if __name__ == "__main__":
    main()
