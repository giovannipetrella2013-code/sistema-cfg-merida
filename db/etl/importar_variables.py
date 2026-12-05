from __future__ import annotations

import hashlib
import re
import unicodedata
from datetime import date, datetime
from pathlib import Path
from uuid import UUID

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "variables"
OUT = ROOT / "db" / "init" / "002_datos_reales.sql"

MUNICIPIOS = {
    "1": ("Alberto Adriani", 8.6167, -71.6500),
    "2": ("Andr?s Bello", 8.7167, -71.4500),
    "3": ("Arzobispo Chac?n", 8.1000, -71.4333),
    "4": ("Campo El?as", 8.5500, -71.2333),
    "5": ("Guaraque", 8.1500, -71.7333),
    "6": ("Julio C?sar Salas", 9.2500, -71.0333),
    "7": ("Justo Brice?o", 9.0333, -70.9833),
    "8": ("Libertador", 8.5983, -71.1453),
    "9": ("Santos Marquina", 8.6333, -71.0667),
    "10": ("Miranda", 9.0000, -70.7333),
    "11": ("Antonio Pinto Salinas", 8.3833, -71.6333),
    "12": ("Obispo Ramos de Lora", 8.7830, -71.4830),
    "13": ("Caracciolo Parra Olmedo", 8.9667, -71.2667),
    "14": ("Cardenal Quintero", 8.8667, -70.9833),
    "15": ("Pueblo Llano", 8.9167, -70.6667),
    "16": ("Rangel", 8.7500, -70.9167),
    "17": ("Rivas D?vila", 8.2500, -71.8000),
    "18": ("Sucre", 8.5000, -71.3833),
    "19": ("Tovar", 8.3333, -71.7500),
    "20": ("Tulio Febres Cordero", 9.1500, -70.9800),
    "21": ("Padre Noguera", 7.7500, -71.6500),
    "22": ("Aricagua", 8.2167, -71.1333),
    "23": ("Zea", 8.3833, -71.7167),
}
MUN_ALIASES = {
    "ob ramos de lora": "12",
    "obispo ramos de lora": "12",
    "rivas davila": "17",
    "caracciolo parra": "13",
    "tulio f cordero": "20",
    "antonio pinto s": "11",
}

ACCENTS = {
    "ADRIANI": "Adriani",
    "ANDRES": "Andrés",
    "ARICAGUA": "Aricagua",
    "ARZOBISPO": "Arzobispo",
    "BACON": "Bacón",
    "BRICENO": "Briceño",
    "CAÑO": "Caño",
    "CANAGUA": "Canaguá",
    "CAPURI": "Capurí",
    "CARACCIOLO": "Caracciolo",
    "CHACON": "Chacón",
    "CHIGUARA": "Chiguará",
    "CRISTOBAL": "Cristóbal",
    "DIAZ": "Díaz",
    "ELIAS": "Elías",
    "FERNANDEZ": "Fernández",
    "GABRIEL": "Gabriel",
    "GERONIMO": "Gerónimo",
    "GONZALEZ": "González",
    "GUAIMARAL": "Guaimaral",
    "HECTOR": "Héctor",
    "JACINTO": "Jacinto",
    "JOSE": "José",
    "JULIO": "Julio",
    "MALDONADO": "Maldonado",
    "MARIA": "María",
    "MENDEZ": "Méndez",
    "MONTALBAN": "Montalbán",
    "MUCUCHACHI": "Mucuchachí",
    "MUCUCHIES": "Mucuchíes",
    "MUCUTUY": "Mucutuy",
    "NUCETE": "Nucete",
    "PAEZ": "Páez",
    "PALACIOS": "Palacios",
    "PEÑA": "Peña",
    "PEREZ": "Pérez",
    "PIÑANGO": "Piñango",
    "PICON": "Picón",
    "RAMIREZ": "Ramírez",
    "RIO": "Río",
    "RODRIGUEZ": "Rodríguez",
    "ROMULO": "Rómulo",
    "SARDI": "Sardi",
    "SPINETTI": "Spinetti",
    "SUAREZ": "Suárez",
    "TUCANI": "Tucaní",
    "VASQUEZ": "Vásquez",
    "ZEA": "Zea",
}

CONNECTORS = {"de", "del", "la", "las", "los", "el", "y", "e"}
LEGACY_CC = re.compile(r"^\d{2}-\d{2}-\d{2}-\d{3}-\d{4}$")
SITUR_CC = re.compile(r"^[A-Z]-CCO-\d{2}-\d{2}-\d{2}-\d{6}$")
SITUR_COMUNA = re.compile(r"^C-[A-Z]{3}-\d{4}-\d{2}-\d{4,5}$")
CNE_COMUNA = re.compile(r"^COM_\d{9}$")


def norm(value: object) -> str:
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = re.sub(r"^(mp|pq|edo|cm)\.?\s*", "", text.strip(), flags=re.I)
    text = re.sub(r"[^a-z0-9]+", " ", text.lower())
    return re.sub(r"\s+", " ", text).strip()


def pretty(value: object) -> str:
    text = re.sub(r"^(MP|PQ|EDO|CM)\.?\s*", "", str(value or "").strip(), flags=re.I)
    tokens = re.split(r"\s+", text.replace(".", ". "))
    result: list[str] = []
    for index, token in enumerate(tokens):
        clean = token.strip(".,")
        if not clean:
            continue
        upper = clean.upper()
        if upper in ACCENTS:
            word = ACCENTS[upper]
        elif upper == "STA":
            word = "Santa"
        elif upper in {"PTE", "GRAL", "CNEL", "DR", "OB"}:
            word = upper.title() + "."
        elif clean.lower() in CONNECTORS and index > 0:
            word = clean.lower()
        elif len(clean) == 1:
            word = upper + "."
        else:
            word = clean.capitalize()
        result.append(word)
    return " ".join(result).replace("..", ".").strip()


def sql(value: object) -> str:
    if value is None or value == "":
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def sql_date(value: date | None) -> str:
    return "NULL" if value is None else "'" + value.isoformat() + "'::date"


def parse_date(value: object) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def parse_rif(value: object) -> str | None:
    text = re.sub(r"[^A-Z0-9]", "", str(value or "").upper())
    return text if re.fullmatch(r"[VECJPG]\d{9}", text) else None


def estatus(value: object) -> str:
    text = norm(value)
    if "renovad" in text:
        return "RENOVADO_2026"
    if "vencid" in text:
        return "VENCIDO"
    if "historic" in text:
        return "HISTORICO"
    return "VIGENTE"


def point(code: str, capital: tuple[float, float], spread: float) -> tuple[float, float]:
    digest = hashlib.md5(code.encode("utf-8")).digest()
    lat = capital[0] + (digest[0] / 255 - 0.5) * 2 * spread
    lon = capital[1] + (digest[1] / 255 - 0.5) * 2 * spread
    return round(lat, 5), round(lon, 5)


def load(name: str) -> list[tuple]:
    workbook = openpyxl.load_workbook(SRC / name, read_only=True, data_only=True)
    sheet = workbook.worksheets[0]
    rows = list(sheet.iter_rows(min_row=2, values_only=True))
    workbook.close()
    return rows


def persona_uuid(code: str) -> str:
    return str(UUID(hashlib.md5(("persona:" + code).encode("utf-8")).hexdigest()))


def main() -> None:
    salas_rows = load("salas de gobierno.xlsx")
    cc_rows = load("consejos comunales.xlsx")
    matriz_rows = load("matriz de estatus de consejos comunales.xlsx")
    registro_rows = load("estatus de registros de consejos comunales.xlsx")

    mun_by_name: dict[str, str] = {}
    for row in salas_rows:
        code = str(row[2] or "").strip()
        if code in MUNICIPIOS:
            mun_by_name[norm(row[3])] = code
    mun_by_name.update(MUN_ALIASES)

    parroquias: dict[tuple[str, str], dict] = {}
    for row in salas_rows:
        mun_code = str(row[2] or "").strip()
        if mun_code not in MUNICIPIOS or not row[5]:
            continue
        name = pretty(row[5])
        key = (mun_code, norm(name))
        parroquias.setdefault(
            key,
            {"code": str(row[4] or "").strip() or None, "name": name, "mun": mun_code},
        )

    for row in matriz_rows:
        if not row[1] or not row[2]:
            continue
        mun_code = mun_by_name.get(norm(row[1]))
        if not mun_code:
            continue
        name = pretty(row[2])
        key = (mun_code, norm(name))
        parroquias.setdefault(key, {"code": None, "name": name, "mun": mun_code})

    comunas: dict[str, dict] = {}
    for row in cc_rows:
        code = str(row[4] or "").strip()
        if not CNE_COMUNA.match(code):
            continue
        co_situr = str(row[5] or "").strip()
        item = comunas.setdefault(
            code,
            {
                "nombre": pretty(row[6]) or code,
                "co_situr": co_situr if SITUR_COMUNA.match(co_situr) else None,
                "legacy": None if SITUR_COMUNA.match(co_situr) else (co_situr or None),
                "tipo": "CIRCUITO" if "CIRCUIT" in norm(row[9]).upper() else "COMUNA",
                "mun": mun_by_name.get(norm(row[3])),
                "par": None,
            },
        )

    referencia: dict[str, dict] = {}
    for row in registro_rows:
        values = [str(value).strip() if value is not None else "" for value in row]
        code = next((value for value in values if SITUR_CC.match(value)), None)
        if not code:
            code = next((value for value in values if value.startswith("CC-")), None)
        if not code:
            code = next((value for value in values if LEGACY_CC.match(value)), None)
        if not code:
            continue
        rif = next((parsed for parsed in (parse_rif(value) for value in values) if parsed), None)
        fecha = next((parsed for parsed in (parse_date(value) for value in row) if parsed), None)
        current = referencia.setdefault(code, {"rif": None, "fecha": None})
        current["rif"] = current["rif"] or rif
        current["fecha"] = current["fecha"] or fecha

    consejos: dict[str, dict] = {}
    skipped = 0
    for row in matriz_rows:
        code = str(row[5] or "").strip()
        if not code:
            continue
        mun_code = mun_by_name.get(norm(row[1]))
        if not mun_code:
            skipped += 1
            continue
        parroquia_name = pretty(row[2])
        parroquia_key = (mun_code, norm(parroquia_name))
        parroquias.setdefault(
            parroquia_key,
            {"code": None, "name": parroquia_name, "mun": mun_code},
        )
        comuna_code = str(row[3] or "").strip()
        if comuna_code and comuna_code not in comunas:
            comunas[comuna_code] = {
                "nombre": pretty(row[4]) or comuna_code,
                "co_situr": None,
                "legacy": None,
                "tipo": "COMUNA",
                "mun": mun_code,
                "par": parroquia_key,
            }
        if comuna_code:
            comunas[comuna_code]["mun"] = comunas[comuna_code].get("mun") or mun_code
            comunas[comuna_code]["par"] = comunas[comuna_code].get("par") or parroquia_key
        if code in consejos:
            continue
        ref = referencia.get(code, {"rif": None, "fecha": None})
        consejos[code] = {
            "nombre": str(row[6] or "").strip() or code,
            "comuna": comuna_code or None,
            "mun": mun_code,
            "par": parroquia_key,
            "estatus": estatus(row[7]),
            "vencimiento": parse_date(row[8]),
            "rif": ref["rif"],
            "registro": ref["fecha"],
            "legacy": not bool(SITUR_CC.match(code)),
        }

    lines: list[str] = []
    lines.append("SET search_path = sigmpp, public;")
    lines.append("")
    lines.append("INSERT INTO estado (codigo_cne, nombre) VALUES ('12', 'Mérida');")
    lines.append("")
    for code, (name, _, _) in MUNICIPIOS.items():
        lines.append(
            "INSERT INTO municipio (estado_id, codigo_cne, nombre) "
            f"SELECT id, {sql(code)}, {sql(name)} FROM estado WHERE codigo_cne = '12' "
            "ON CONFLICT (codigo_cne) DO NOTHING;"
        )
    lines.append("")
    for (mun_code, _), item in sorted(parroquias.items()):
        if not item["name"]:
            continue
        lines.append(
            "INSERT INTO parroquia (municipio_id, codigo_cne, nombre) "
            f"SELECT id, {sql(item['code'])}, {sql(item['name'])} FROM municipio "
            f"WHERE codigo_cne = {sql(mun_code)} "
            "ON CONFLICT (municipio_id, nombre) DO NOTHING;"
        )
    lines.append("")
    for code, item in sorted(comunas.items()):
        if not item.get("mun"):
            continue
        parroquia_name = None
        if item.get("par"):
            parroquia_name = parroquias.get(item["par"], {}).get("name")
        if not parroquia_name:
            parroquia_name = sorted(
                entry["name"] for (mun, _), entry in parroquias.items() if mun == item["mun"] and entry["name"]
            )[0]
        lines.append(
            "INSERT INTO comuna (cod_com_cne, co_situr, co_situr_legacy, nombre, tipo, parroquia_id) "
            f"VALUES ({sql(code)}, {sql(item['co_situr'])}, {sql(item['legacy'])}, "
            f"{sql(item['nombre'])}, {sql(item['tipo'])}::tipo_opp, "
            "(SELECT p.id FROM parroquia p JOIN municipio m ON m.id = p.municipio_id "
            f"WHERE m.codigo_cne = {sql(item['mun'])} AND p.nombre = {sql(parroquia_name)})) "
            "ON CONFLICT (cod_com_cne) DO NOTHING;"
        )
    lines.append("")
    for code, item in sorted(consejos.items()):
        capital = MUNICIPIOS[item["mun"]][1:]
        lat, lon = point(code, capital, 0.045)
        parroquia_name = parroquias[item["par"]]["name"]
        lines.append(
            "INSERT INTO consejo_comunal (codigo_situr, nombre, rif, comuna_id, parroquia_id, "
            "estatus, fecha_registro, fecha_vencimiento, es_indigena, es_codigo_legacy, geom, geom_fuente) "
            f"VALUES ({sql(code)}, {sql(item['nombre'])}, {sql(item['rif'])}, "
            f"(SELECT id FROM comuna WHERE cod_com_cne = {sql(item['comuna'])}), "
            "(SELECT p.id FROM parroquia p JOIN municipio m ON m.id = p.municipio_id "
            f"WHERE m.codigo_cne = {sql(item['mun'])} AND p.nombre = {sql(parroquia_name)}), "
            f"{sql(item['estatus'])}::estatus_cc, {sql_date(item['registro'])}, "
            f"{sql_date(item['vencimiento'])}, false, {str(item['legacy']).lower()}, "
            f"ST_SetSRID(ST_MakePoint({lon}, {lat}), 4326), 'ESTIMADO'::fuente_geo) "
            "ON CONFLICT (codigo_situr) DO NOTHING;"
        )
    lines.append("")
    personas: list[str] = []
    salas: list[str] = []
    salas_importadas = 0
    for index, row in enumerate(salas_rows, start=1):
        comuna_code = str(row[6] or "").strip()
        if not CNE_COMUNA.match(comuna_code):
            continue
        mun_code = str(row[2] or "").strip()
        if mun_code not in MUNICIPIOS or not row[5]:
            continue
        parroquia_name = pretty(row[5])
        parroquia_key = (mun_code, norm(parroquia_name))
        if parroquia_key not in parroquias:
            continue
        sala_code = f"SALA-{comuna_code}-{index}"
        responsable = str(row[11] or "").strip()
        telefono = str(row[13] or "").strip()
        correo = str(row[14] or "").strip()
        alternate = str(row[15] or "").strip()
        observacion = str(row[16] or "").strip()
        direccion = str(row[9] or "").strip() or "Dirección por definir en levantamiento de campo"
        capacidad = row[10] if isinstance(row[10], (int, float)) and row[10] > 0 else None
        persona_id = None
        if responsable:
            persona_id = persona_uuid(sala_code)
            partes = responsable.split()
            nombres = pretty(" ".join(partes[:2]))
            apellidos = pretty(" ".join(partes[2:])) or "."
            personas.append(
                "INSERT INTO persona (id, nombres, apellidos, telefono, correo) VALUES "
                f"('{persona_id}'::uuid, {sql(nombres)}, {sql(apellidos)}, "
                f"{sql(telefono or None)}, {sql(correo or None)}) ON CONFLICT (id) DO NOTHING;"
            )
        capital = MUNICIPIOS[mun_code][1:]
        lat, lon = point(sala_code, capital, 0.02)
        nombre = f"Sala de Gobierno Popular {pretty(row[8]) or comuna_code}"
        salas.append(
            "INSERT INTO sala_gobierno (codigo, nombre, comuna_id, parroquia_id, direccion_exacta, "
            "capacidad, responsable_id, telefono_alternativo, correo, observacion, geom, geom_fuente) "
            f"VALUES ({sql(sala_code)}, {sql(nombre)}, "
            f"(SELECT id FROM comuna WHERE cod_com_cne = {sql(comuna_code)}), "
            "(SELECT p.id FROM parroquia p JOIN municipio m ON m.id = p.municipio_id "
            f"WHERE m.codigo_cne = {sql(mun_code)} AND p.nombre = {sql(parroquia_name)}), "
            f"{sql(direccion)}, {capacidad if capacidad else 'NULL'}, "
            f"{('(' + sql(persona_id) + '::uuid)') if persona_id else 'NULL'}, "
            f"{sql(alternate or None)}, {sql(correo or None)}, {sql(observacion or None)}, "
            f"ST_SetSRID(ST_MakePoint({lon}, {lat}), 4326), 'ESTIMADO'::fuente_geo) "
            "ON CONFLICT (codigo) DO NOTHING;"
        )
        salas_importadas += 1

    lines.extend(personas)
    lines.append("")
    lines.extend(salas)
    lines.append("")
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"municipios: {len(MUNICIPIOS)}")
    print(f"parroquias: {len([item for item in parroquias.values() if item['name']])}")
    print(f"comunas: {len(comunas)}")
    print(f"consejos: {len(consejos)} (omitidos por territorio: {skipped})")
    print(f"salas: {salas_importadas}")
    print(f"rif cargados: {sum(1 for item in consejos.values() if item['rif'])}")
    print(f"archivo: {OUT} ({OUT.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
