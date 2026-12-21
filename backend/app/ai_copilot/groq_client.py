from __future__ import annotations

import json
import logging
import os
import re
import time
from typing import Any

import httpx

from ..schemas import CanonicalLayoutSchema
from .schemas import ParsedFacilitySpec

logger = logging.getLogger(__name__)

GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models"
DEFAULT_GROQ_MODEL = "llama-3.1-8b-instant"

ALLOWED_INTENTS = {
    "generate_single",
    "generate_alternatives",
    "modify_resize",
    "modify_move",
    "modify_add_airlock",
    "optimize_travel",
    "ui_action",
}

_TRANSIENT_HTTP_STATUSES = {429, 500, 502, 503, 504}
_MAX_TRANSIENT_RETRIES = 2
_RETRY_BACKOFF_BASE_S = 0.6
_HTTP_TIMEOUT = httpx.Timeout(connect=10.0, read=30.0, write=10.0, pool=5.0)

ALLOWED_ROOM_TYPES = [
    "Raw Material Storage",
    "Weighing and Dispensing",
    "Compounding",
    "Mixing",
    "Granulation",
    "Drying",
    "Compression",
    "Coating",
    "Aseptic Filling",
    "Packaging",
    "Quality Control",
    "MAL",
    "PAL",
    "Change Room",
    "Equipment Washing",
    "Clean Corridor",
    "Utility Room",
    "Bottle Washing & Filling",
    "Liquid Compounding",
    "Bandage Coating & Slitting",
    "Thermal Heating/Curing Room",
    "Cold/Cooling Stabilization Room",
    "Secondary Packaging (Blister/Strip/Bottle)",
    "Divergence Distribution Hub",
]

ALLOWED_ISO = ["ISO 5", "ISO 6", "ISO 7", "ISO 8", "CNC"]

ALLOWED_EQUIPMENT = [
    "mixing_vessel",
    "reactor",
    "storage_tank",
    "autoclave",
    "filling_machine",
    "tablet_press",
    "granulator",
    "dryer",
    "coating_machine",
    "packaging_machine",
    "hvac_unit",
]

ALLOWED_TOPOLOGIES = [
    "linear_spine",
    "central_core",
    "dual_corridor",
    "compact_grid",
    "u_shape",
    "branching_tree",
]


class GroqIntegrationError(RuntimeError):
    """Raised when Groq API call fails or returns invalid structured output."""


def resolve_groq_key(explicit_key: str | None = None) -> str | None:
    if explicit_key and explicit_key.strip():
        return explicit_key.strip()
    env_key = os.environ.get("GROQ_API_KEY", "").strip()
    return env_key or None


def _normalize_room_type(raw: str) -> str:
    val = raw.strip()
    if val in ALLOWED_ROOM_TYPES:
        return val
    low = val.lower()
    mapping = {
        "storage": "Raw Material Storage",
        "raw": "Raw Material Storage",
        "warehouse": "Raw Material Storage",
        "finished": "Raw Material Storage",
        "dispens": "Weighing and Dispensing",
        "weigh": "Weighing and Dispensing",
        "sampl": "Weighing and Dispensing",
        "compound": "Compounding",
        "mix": "Mixing",
        "blend": "Mixing",
        "granul": "Granulation",
        "dry": "Drying",
        "compress": "Compression",
        "tablet": "Compression",
        "coat": "Coating",
        "aseptic": "Aseptic Filling",
        "fill": "Aseptic Filling",
        "sterile": "Aseptic Filling",
        "packag": "Packaging",
        "qc": "Quality Control",
        "quality": "Quality Control",
        "lab": "Quality Control",
        "mal": "MAL",
        "material airlock": "MAL",
        "pal": "PAL",
        "personnel airlock": "PAL",
        "change": "Change Room",
        "gown": "Change Room",
        "wash": "Equipment Washing",
        "corridor": "Clean Corridor",
        "hall": "Clean Corridor",
        "util": "Utility Room",
        "hvac": "Utility Room",
        "bottle": "Bottle Washing & Filling",
        "syrup": "Liquid Compounding",
        "liquid": "Liquid Compounding",
        "bandage": "Bandage Coating & Slitting",
        "gauze": "Bandage Coating & Slitting",
        "dressing": "Bandage Coating & Slitting",
        "slit": "Bandage Coating & Slitting",
        "heat": "Thermal Heating/Curing Room",
        "curing": "Thermal Heating/Curing Room",
        "thermal": "Thermal Heating/Curing Room",
        "cool": "Cold/Cooling Stabilization Room",
        "cold": "Cold/Cooling Stabilization Room",
        "chilled": "Cold/Cooling Stabilization Room",
        "blister": "Secondary Packaging (Blister/Strip/Bottle)",
        "strip": "Secondary Packaging (Blister/Strip/Bottle)",
        "pouch": "Secondary Packaging (Blister/Strip/Bottle)",
        "divergence": "Divergence Distribution Hub",
        "branch hub": "Divergence Distribution Hub",
    }
    for k, target in mapping.items():
        if k in low:
            return target
    return "Compounding"


def _normalize_iso(raw: str) -> str:
    val = raw.strip().upper().replace("ISO", "ISO ").replace("  ", " ").strip()
    if val in ALLOWED_ISO:
        return val
    for digit in ("5", "6", "7", "8"):
        if digit in val:
            return f"ISO {digit}"
    return "CNC" if "CNC" in val or "UNCLASS" in val else "ISO 8"


def _normalize_equipment(raw_list: list[Any]) -> list[str]:
    out: list[str] = []
    for item in raw_list:
        s = str(item).strip().lower().replace(" ", "_")
        if s in ALLOWED_EQUIPMENT:
            out.append(s)
            continue
        for eq in ALLOWED_EQUIPMENT:
            if eq.split("_")[0] in s:
                out.append(eq)
                break
    return out


def _extract_json_object(content: str) -> dict[str, Any]:
    """Extract and parse a JSON object from LLM text, handling markdown code fences."""
    text = content.strip()
    if not text:
        raise ValueError("Empty response content from Groq.")
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL | re.IGNORECASE)
        candidate = fenced.group(1) if fenced else None
        if not candidate:
            start = text.find("{")
            end = text.rfind("}")
            if start == -1 or end <= start:
                raise ValueError("Response did not contain a valid JSON object.")
            candidate = text[start : end + 1]
        parsed = json.loads(candidate)
    if not isinstance(parsed, dict):
        raise ValueError(f"Expected a JSON object, got {type(parsed).__name__}.")
    return parsed


def _safe_float(val: Any, default: float | None = None) -> float | None:
    if val is None or isinstance(val, bool):
        return default
    try:
        f = float(val)
        return f if f == f else default  # reject NaN
    except (TypeError, ValueError):
        return default


def _post_with_retry(
    client: httpx.Client,
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
) -> httpx.Response:
    """POST with bounded exponential backoff on transient HTTP/network failures."""
    last_exc: httpx.HTTPError | None = None
    for attempt in range(_MAX_TRANSIENT_RETRIES + 1):
        try:
            res = client.post(url, headers=headers, json=payload)
            if res.status_code not in _TRANSIENT_HTTP_STATUSES or attempt == _MAX_TRANSIENT_RETRIES:
                return res
            retry_after_raw = res.headers.get("retry-after")
            delay = _RETRY_BACKOFF_BASE_S * (2**attempt)
            if retry_after_raw:
                parsed_after = _safe_float(retry_after_raw)
                if parsed_after is not None:
                    delay = min(5.0, max(0.2, parsed_after))
            logger.warning(
                "Groq transient HTTP %s (attempt %s/%s); retrying in %.2fs",
                res.status_code,
                attempt + 1,
                _MAX_TRANSIENT_RETRIES + 1,
                delay,
            )
            time.sleep(delay)
        except (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError) as exc:
            last_exc = exc
            if attempt == _MAX_TRANSIENT_RETRIES:
                raise
            delay = _RETRY_BACKOFF_BASE_S * (2**attempt)
            logger.warning(
                "Groq transient network error %s (attempt %s/%s); retrying in %.2fs",
                type(exc).__name__,
                attempt + 1,
                _MAX_TRANSIENT_RETRIES + 1,
                delay,
            )
            time.sleep(delay)
    if last_exc is not None:
        raise last_exc
    raise RuntimeError("Unexpected retry loop exit")


def _normalize_groq_payload(parsed_dict: dict[str, Any], prompt: str) -> dict[str, Any]:
    parsed_dict["raw_prompt"] = prompt

    if parsed_dict.get("intent") not in ALLOWED_INTENTS:
        low_p = prompt.lower()
        if "3 " in low_p or "three " in low_p or "alternative" in low_p:
            parsed_dict["intent"] = "generate_alternatives"
        else:
            parsed_dict["intent"] = "generate_single"

    alt_cnt = parsed_dict.get("alternative_count")
    try:
        parsed_dict["alternative_count"] = max(1, min(3, int(alt_cnt))) if alt_cnt is not None else 1
    except (TypeError, ValueError):
        parsed_dict["alternative_count"] = 1

    fac = parsed_dict.get("facility")
    if not isinstance(fac, dict):
        fac = {}
    if not fac.get("name"):
        fac["name"] = "Pharmaceutical Facility"
    if fac.get("topology") not in ALLOWED_TOPOLOGIES:
        fac["topology"] = "linear_spine"
    fac["height"] = max(2.6, _safe_float(fac.get("height"), 3.6) or 3.6)
    floors_val = fac.get("floors")
    try:
        fac["floors"] = max(1, int(floors_val)) if floors_val is not None else 1
    except (TypeError, ValueError):
        fac["floors"] = 1
    for dim_key in ("total_area", "length", "width"):
        v = _safe_float(fac.get(dim_key))
        fac[dim_key] = v if (v is not None and v > 0) else None
    parsed_dict["facility"] = fac

    raw_rooms = parsed_dict.get("rooms")
    if isinstance(raw_rooms, list):
        norm_rooms: list[dict[str, Any]] = []
        for rm in raw_rooms:
            if not isinstance(rm, dict):
                continue
            rm_type = _normalize_room_type(str(rm.get("type") or rm.get("name") or "Compounding"))
            rm_name = str(rm.get("name") or rm_type).strip()
            rm_iso = _normalize_iso(str(rm.get("iso_class") or "ISO 8"))
            area_val = _safe_float(rm.get("area"))
            area = max(12.0, area_val) if area_val is not None else 42.0
            pressure = _safe_float(rm.get("pressure_pa"), 15.0)
            if pressure is None:
                pressure = 15.0
            # Guard against LLMs returning absolute atmospheric pressure (~101325 Pa)
            # instead of relative cleanroom differential pressure (0..60 Pa).
            if abs(pressure) > 200.0:
                iso_rel = {"ISO 5": 45.0, "ISO 6": 35.0, "ISO 7": 30.0, "ISO 8": 15.0, "CNC": 5.0}
                pressure = 0.0 if rm_type == "Utility Room" else iso_rel.get(rm_iso, 15.0)
            pressure = max(-30.0, min(80.0, pressure))
            rm_len = _safe_float(rm.get("length"))
            rm_wid = _safe_float(rm.get("width"))
            eq = _normalize_equipment(rm.get("required_equipment") or []) if isinstance(rm.get("required_equipment"), list) else []
            adj = [str(a) for a in (rm.get("adjacent_to") or [])] if isinstance(rm.get("adjacent_to"), list) else []
            norm_rooms.append(
                {
                    "name": rm_name,
                    "type": rm_type,
                    "iso_class": rm_iso,
                    "area": area,
                    "length": rm_len if (rm_len is not None and rm_len > 0) else None,
                    "width": rm_wid if (rm_wid is not None and rm_wid > 0) else None,
                    "pressure_pa": pressure,
                    "required_equipment": eq,
                    "adjacent_to": adj,
                    "isolated": bool(rm.get("isolated", False)),
                }
            )
        parsed_dict["rooms"] = norm_rooms

    if not isinstance(parsed_dict.get("missing_info_notes"), list):
        parsed_dict["missing_info_notes"] = []
    else:
        parsed_dict["missing_info_notes"] = [str(n) for n in parsed_dict["missing_info_notes"]]

    constraints = parsed_dict.get("constraints")
    if not isinstance(constraints, dict):
        parsed_dict["constraints"] = {}

    mod = parsed_dict.get("modification")
    if isinstance(mod, dict):
        airlock_raw = str(mod.get("airlock_type") or "").strip().upper()
        if airlock_raw in ("MAL", "PAL"):
            mod["airlock_type"] = airlock_raw
        elif "PAL" in airlock_raw or "PERSONNEL" in airlock_raw:
            mod["airlock_type"] = "PAL"
        else:
            mod["airlock_type"] = "MAL"

        allowed_ui = {"show_pressure", "show_flows", "show_3d", "show_2d"}
        if mod.get("ui_command") not in allowed_ui:
            mod["ui_command"] = None

        mod["target_area_m2"] = _safe_float(mod.get("target_area_m2"))
        mod["scale_factor"] = _safe_float(mod.get("scale_factor"))

        has_any_target = any(
            mod.get(k) is not None
            for k in ("target_room_query", "secondary_room_query", "target_area_m2", "scale_factor", "ui_command")
        )
        if not has_any_target and parsed_dict.get("intent") in ("generate_single", "generate_alternatives"):
            parsed_dict["modification"] = None
    elif mod is not None:
        parsed_dict["modification"] = None

    return parsed_dict


_NON_CHAT_MODEL_TOKENS = (
    "whisper",
    "guard",
    "tts",
    "orpheus",
    "playai",
    "moderation",
    "embed",
    "rerank",
)

_PREFERRED_CHAT_MODELS = [
    "llama-3.1-8b-instant",
    "llama-3.3-70b-versatile",
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
    "qwen/qwen3-32b",
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "llama3-70b-8192",
    "llama3-8b-8192",
    "mixtral-8x7b-32768",
    "gemma2-9b-it",
]


def _is_chat_model_id(model_id: str) -> bool:
    low = model_id.lower()
    return bool(model_id) and not any(tok in low for tok in _NON_CHAT_MODEL_TOKENS)


def _pick_available_groq_model(
    client: httpx.Client,
    api_key: str,
    excluded_models: set[str] | str,
) -> str | None:
    excluded = {excluded_models} if isinstance(excluded_models, str) else set(excluded_models)
    try:
        res = client.get(
            GROQ_MODELS_URL,
            headers={"Authorization": f"Bearer {api_key}"},
        )
        if res.status_code != 200:
            return None
        ids = [
            str(m.get("id", ""))
            for m in res.json().get("data", [])
            if _is_chat_model_id(str(m.get("id", "")))
        ]
        for p in _PREFERRED_CHAT_MODELS:
            if p in ids and p not in excluded:
                return p
        for mid in ids:
            if mid not in excluded:
                return mid
    except Exception:
        return None
    return None


def groq_parse_prompt(
    prompt: str,
    api_key: str,
    model: str | None = None,
    current_layout: CanonicalLayoutSchema | None = None,
) -> ParsedFacilitySpec:
    chosen_model = (model or os.environ.get("GROQ_MODEL") or DEFAULT_GROQ_MODEL).strip()

    existing_rooms_summary = (
        [
            {
                "name": r.name,
                "type": r.type,
                "iso": r.isoClass,
                "area": round(r.length * r.width, 1),
            }
            for r in current_layout.rooms
        ]
        if current_layout
        else []
    )

    system_prompt = (
        "You are an expert pharmaceutical facility planning AI. Convert the user's natural-language request "
        "into a tailored, non-generic JSON specification matching this schema:\n"
        "{\n"
        '  "intent": "generate_single" | "generate_alternatives" | "modify_resize" | "modify_move" | "modify_add_airlock" | "optimize_travel" | "ui_action",\n'
        '  "raw_prompt": string,\n'
        "  \"facility\": { \"name\": string, \"total_area\": number|null, \"length\": number|null, \"width\": number|null, \"height\": number, \"floors\": number, \"facility_type\": string, \"personnel_count\": number|null, \"topology\": \"linear_spine\"|\"central_core\"|\"dual_corridor\"|\"compact_grid\"|\"u_shape\"|\"branching_tree\" },\n"
        "  \"rooms\": [ { \"name\": string, \"type\": RoomType, \"iso_class\": IsoClass, \"area\": number, \"pressure_pa\": number, \"required_equipment\": EquipmentCategory[], \"adjacent_to\": string[], \"isolated\": boolean, \"line_role\": \"shared_upstream\"|\"divergence_hub\"|\"branch_a\"|\"branch_b\"|\"branch_c\"|\"packaging\"|null, \"served_products\": string[], \"thermal_or_chemical_tag\": string|null, \"is_divergence_point\": boolean } ],\n"
        "  \"products\": [ { \"name\": string, \"product_category\": \"tablet\"|\"bottle_liquid\"|\"bandage_dressing\"|\"capsule\"|\"ointment\"|\"other\", \"apis\": string[], \"shared_base_key\": string, \"process_modifiers\": (\"heating\"|\"cooling\"|\"extra_chemical\"|\"coating\"|\"custom_packaging\")[], \"packaging_type\": string } ],\n"
        "  \"process_graph\": { \"nodes\": [], \"edges\": [] },\n"
        "  \"divergence_summary\": string,\n"
        '  "constraints": { "avoid_room_overlap": true, "respect_room_adjacency": true, "maintain_equipment_clearance": true, "enforce_pressure_zoning": true, "preserve_external_dimensions": boolean },\n'
        '  "modification": { "target_room_query": string|null, "secondary_room_query": string|null, "target_area_m2": number|null, "scale_factor": number|null, "airlock_type": "MAL"|"PAL", "ui_command": "show_pressure"|"show_flows"|"show_3d"|"show_2d"|null } | null,\n'
        '  "missing_info_notes": string[],\n'
        '  "alternative_count": number\n'
        "}\n"
        f"Allowed RoomType values: {ALLOWED_ROOM_TYPES}\n"
        f"Allowed IsoClass values: {ALLOWED_ISO}\n"
        f"Allowed EquipmentCategory values: {ALLOWED_EQUIPMENT}\n"
        "Important design rules:\n"
        "- Tailor rooms, areas, equipment, and topology specifically to the user's prompt! Do NOT output the same generic room list for every prompt.\n"
        "- Choose topology based on facility needs: 'branching_tree' whenever multiple products, shared upstream lines, heating/cooling splits, or multiple dosage formats (tablets, liquid bottles, bandages) are requested; 'central_core' for aseptic/ISO 5 sterile suites; 'dual_corridor' for segregated high-volume OSD plants; 'compact_grid' for small labs/QC/pilot plants; 'u_shape' for multi-wing facilities; 'linear_spine' for standard inline plants.\n"
        "- For multi-medicine requests (e.g., Dolo-650 and Paracetamol share Acetaminophen/Paracetamol), merge identical upstream stages into shared_upstream rooms and branch at a 'Divergence Distribution Hub' for heating, cooling, extra_chemical, coating, or packaging splits.\n"
        "- Include realistic room areas in m² (e.g. 24 to 180 m²) that sum appropriately if total_area is specified.\n"
        "- If the user asks for 3 layouts or 3 alternatives, set intent='generate_alternatives' and alternative_count=3.\n"
        "- If the user asks to resize/increase/enlarge a room, set intent='modify_resize' and populate modification.\n"
        "- If the user asks to add an airlock between two rooms, set intent='modify_add_airlock' and populate modification.\n"
        "- If the user asks to optimize or minimize material travel distance, set intent='optimize_travel'.\n"
        "- If the user asks to show pressure zoning/flows, set intent='ui_action'.\n"
        f"Current workspace rooms (for follow-up context): {json.dumps(existing_rooms_summary)}"
    )

    try:
        with httpx.Client(timeout=_HTTP_TIMEOUT) as client:
            tried_models: set[str] = set()
            active_model = chosen_model
            if not _is_chat_model_id(active_model):
                tried_models.add(active_model)
                active_model = _pick_available_groq_model(client, api_key, tried_models) or DEFAULT_GROQ_MODEL

            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            }
            payload = {
                "model": active_model,
                "temperature": 0.25,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": prompt},
                ],
            }
            res = _post_with_retry(client, GROQ_API_URL, headers, payload)
            for _ in range(3):
                if res.status_code < 400:
                    break
                err_low = res.text.lower()
                is_model_issue = res.status_code == 404 or (
                    res.status_code == 400
                    and (
                        "terms acceptance" in err_low
                        or "model" in err_low
                        or "decommissioned" in err_low
                        or "not supported" in err_low
                    )
                )
                if not is_model_issue:
                    break
                tried_models.add(active_model)
                fallback = _pick_available_groq_model(client, api_key, tried_models)
                if not fallback:
                    break
                active_model = fallback
                payload["model"] = active_model
                res = _post_with_retry(client, GROQ_API_URL, headers, payload)
    except httpx.TimeoutException as exc:
        raise GroqIntegrationError(f"AI Engine network error: request timed out ({type(exc).__name__}).") from exc
    except httpx.HTTPError as exc:
        raise GroqIntegrationError(f"AI Engine network error: {type(exc).__name__}: {exc}") from exc

    if res.status_code >= 400:
        detail = res.text
        try:
            err_json = res.json()
            detail = err_json.get("error", {}).get("message", detail)
        except Exception:
            pass
        if res.status_code == 401:
            raise GroqIntegrationError(
                "AI Engine authentication error (401): Invalid or expired API key. Check backend/.env or AI Copilot settings."
            )
        if res.status_code == 429:
            raise GroqIntegrationError(
                f"AI Engine rate limit error (429): Rate limit exceeded after retries. Please wait a moment and try again. ({detail})"
            )
        raise GroqIntegrationError(f"AI Engine error ({res.status_code}): {detail}")

    try:
        data: dict[str, Any] = res.json()
        choices = data.get("choices")
        if not isinstance(choices, list) or not choices:
            raise ValueError("AI Engine response contained no choices.")
        content = choices[0].get("message", {}).get("content", "")
        if not isinstance(content, str):
            raise ValueError("AI Engine message content is not a string.")
        parsed_dict = _extract_json_object(content)
        normalized = _normalize_groq_payload(parsed_dict, prompt)
        return ParsedFacilitySpec.model_validate(normalized)
    except Exception as exc:
        raise GroqIntegrationError(f"AI Engine returned invalid facility specification: {exc}") from exc


def groq_summarize_result(
    prompt: str,
    api_key: str,
    model: str | None,
    layout_summary: dict[str, Any],
) -> str | None:
    chosen_model = (model or os.environ.get("GROQ_MODEL") or DEFAULT_GROQ_MODEL).strip()
    try:
        with httpx.Client(timeout=20.0) as client:
            active_model = chosen_model
            if not _is_chat_model_id(active_model):
                active_model = _pick_available_groq_model(client, api_key, {active_model}) or DEFAULT_GROQ_MODEL
            res = client.post(
                GROQ_API_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": active_model,
                    "temperature": 0.2,
                    "max_tokens": 220,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "You are a pharmaceutical facility engineering copilot. "
                                "Write a concise 2-3 sentence engineering summary based ONLY on the provided metrics. "
                                "Do not claim regulatory certification (cGMP/ISO 14644). "
                                "Refer to ISO classes as assigned design classifications."
                            ),
                        },
                        {
                            "role": "user",
                            "content": f"Prompt: {prompt}\nMetrics: {json.dumps(layout_summary)}",
                        },
                    ],
                },
            )
            if res.status_code in (400, 404):
                fallback = _pick_available_groq_model(client, api_key, {active_model})
                if fallback:
                    res = client.post(
                        GROQ_API_URL,
                        headers={
                            "Authorization": f"Bearer {api_key}",
                            "Content-Type": "application/json",
                        },
                        json={
                            "model": fallback,
                            "temperature": 0.2,
                            "max_tokens": 220,
                            "messages": [
                                {
                                    "role": "system",
                                    "content": (
                                        "You are a pharmaceutical facility engineering copilot. "
                                        "Write a concise 2-3 sentence engineering summary based ONLY on the provided metrics. "
                                        "Do not claim regulatory certification (cGMP/ISO 14644). "
                                        "Refer to ISO classes as assigned design classifications."
                                    ),
                                },
                                {
                                    "role": "user",
                                    "content": f"Prompt: {prompt}\nMetrics: {json.dumps(layout_summary)}",
                                },
                            ],
                        },
                    )
        if res.status_code == 200:
            return str(res.json()["choices"][0]["message"]["content"]).strip()
    except Exception:
        return None
    return None
