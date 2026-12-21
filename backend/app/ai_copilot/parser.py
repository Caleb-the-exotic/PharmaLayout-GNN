from __future__ import annotations

import re
from typing import cast

from ..schemas import CanonicalLayoutSchema, EquipmentCategory, IsoClass, RoomType
from .schemas import (
    ConstraintSpec,
    FacilitySpec,
    ModificationTarget,
    ParsedFacilitySpec,
    PromptIntent,
    RoomSpec,
)

ROOM_CATALOG: list[tuple[list[str], str, RoomType, IsoClass, float, float, list[EquipmentCategory]]] = [
    (["raw material storage", "raw material", "raw storage"], "Raw Material Storage", "Raw Material Storage", "CNC", 80.0, 5.0, ["storage_tank"]),
    (["dispensing", "weighing and dispensing", "weighing"], "Weighing & Dispensing", "Weighing and Dispensing", "ISO 8", 48.0, 20.0, []),
    (["sampling"], "Sampling Suite", "Weighing and Dispensing", "ISO 8", 32.0, 20.0, []),
    (["compounding"], "Compounding Suite", "Compounding", "ISO 7", 72.0, 30.0, ["mixing_vessel"]),
    (["blending", "mixing"], "Mixing & Blending", "Mixing", "ISO 7", 64.0, 30.0, ["mixing_vessel"]),
    (["granulation"], "Granulation", "Granulation", "ISO 8", 72.0, 15.0, ["granulator"]),
    (["drying"], "Drying", "Drying", "ISO 8", 64.0, 15.0, ["dryer"]),
    (["compression"], "Compression", "Compression", "ISO 7", 64.0, 30.0, ["tablet_press"]),
    (["coating"], "Coating", "Coating", "ISO 7", 64.0, 30.0, ["coating_machine"]),
    (["aseptic filling", "sterile filling", "filling"], "Aseptic Filling", "Aseptic Filling", "ISO 5", 80.0, 45.0, ["filling_machine"]),
    (["packaging"], "Packaging", "Packaging", "ISO 8", 72.0, 15.0, ["packaging_machine"]),
    (["quality control", "qc lab", "qc"], "Quality Control", "Quality Control", "ISO 8", 56.0, 15.0, []),
    (["finished goods storage", "finished goods"], "Finished Goods Storage", "Raw Material Storage", "CNC", 80.0, 5.0, []),
    (["equipment washing", "washing"], "Equipment Washing", "Equipment Washing", "ISO 8", 48.0, 15.0, ["autoclave"]),
    (["change room", "gowning"], "Change Room", "Change Room", "ISO 8", 36.0, 15.0, []),
    (["utility", "hvac"], "Utility & HVAC Room", "Utility Room", "CNC", 60.0, 0.0, ["hvac_unit"]),
]


def _extract_number(pattern: str, text: str) -> float | None:
    m = re.search(pattern, text, re.IGNORECASE)
    if not m:
        return None
    raw = m.group(1).replace(",", "")
    try:
        return float(raw)
    except ValueError:
        return None


def _detect_iso_mention(text: str) -> IsoClass | None:
    for iso in ("ISO 5", "ISO 6", "ISO 7", "ISO 8"):
        if iso.lower() in text.lower():
            return cast(IsoClass, iso)
    return None


def _find_room_mentions_in_layout(text: str, layout: CanonicalLayoutSchema | None) -> list[str]:
    if not layout:
        return []
    lower = text.lower()
    hits: list[tuple[int, str]] = []
    for r in layout.rooms:
        r_name = r.name.lower()
        r_type = r.type.lower()
        idx = lower.find(r_name)
        if idx == -1:
            # Try simplified words
            for token in (r_type, r_type.replace("weighing and ", ""), r_name.replace(" suite", "")):
                if len(token) >= 3:
                    idx = lower.find(token)
                    if idx != -1:
                        break
        if idx != -1:
            hits.append((idx, r.name))
    hits.sort(key=lambda x: x[0])
    # Deduplicate preserving order
    seen: set[str] = set()
    ordered: list[str] = []
    for _, name in hits:
        if name not in seen:
            seen.add(name)
            ordered.append(name)
    return ordered


def parse_prompt_to_spec(
    prompt: str,
    current_layout: CanonicalLayoutSchema | None = None,
) -> ParsedFacilitySpec:
    lower = prompt.lower().strip()

    # 1. Check UI action commands first
    if re.search(r"\b(show|enable|display|view)\b.*\b(pressure\s*(zoning|flow|map|overlay)?)\b", lower):
        return ParsedFacilitySpec(
            intent="ui_action",
            raw_prompt=prompt,
            facility=FacilitySpec(name=current_layout.name if current_layout else "Facility"),
            modification=ModificationTarget(ui_command="show_pressure"),
        )
    if re.search(r"\b(show|enable|display)\b.*\b(flow|flows|material flow|personnel flow)\b", lower):
        return ParsedFacilitySpec(
            intent="ui_action",
            raw_prompt=prompt,
            facility=FacilitySpec(name=current_layout.name if current_layout else "Facility"),
            modification=ModificationTarget(ui_command="show_flows"),
        )

    # 2. Check optimization intent
    if any(k in lower for k in ("optimize", "minimize material travel", "reduce material travel", "minimize travel")):
        return ParsedFacilitySpec(
            intent="optimize_travel",
            raw_prompt=prompt,
            facility=FacilitySpec(name=current_layout.name if current_layout else "Facility"),
            constraints=ConstraintSpec(
                avoid_room_overlap=True,
                respect_room_adjacency=True,
                maintain_equipment_clearance=True,
                enforce_pressure_zoning=True,
            ),
        )

    # 3. Check add airlock intent
    if ("add" in lower or "insert" in lower) and ("airlock" in lower or "mal" in lower or "pal" in lower):
        airlock_type = "PAL" if ("personnel" in lower or "pal" in lower) else "MAL"
        mentioned = _find_room_mentions_in_layout(prompt, current_layout)
        target_a = mentioned[0] if len(mentioned) >= 1 else None
        target_b = mentioned[1] if len(mentioned) >= 2 else None
        return ParsedFacilitySpec(
            intent="modify_add_airlock",
            raw_prompt=prompt,
            facility=FacilitySpec(name=current_layout.name if current_layout else "Facility"),
            modification=ModificationTarget(
                target_room_query=target_a,
                secondary_room_query=target_b,
                airlock_type=airlock_type,
            ),
        )

    # 4. Check resize / make larger intent
    preserve_ext = "without changing" in lower and ("external" in lower or "outer" in lower or "footprint" in lower or "dimensions" in lower)
    if any(k in lower for k in ("increase", "resize", "enlarge", "make ")) and (
        "larger" in lower
        or "bigger" in lower
        or "area" in lower
        or "square metre" in lower
        or "square meter" in lower
        or "sqm" in lower
        or "sq m" in lower
        or "m2" in lower
        or "m²" in lower
    ):
        mentioned = _find_room_mentions_in_layout(prompt, current_layout)
        target_area = _extract_number(r"(\d[\d,\.]*)\s*(?:square\s*met(?:re|er)s?|m²|m2|sqm)", lower)
        return ParsedFacilitySpec(
            intent="modify_resize",
            raw_prompt=prompt,
            facility=FacilitySpec(name=current_layout.name if current_layout else "Facility"),
            constraints=ConstraintSpec(preserve_external_dimensions=preserve_ext),
            modification=ModificationTarget(
                target_room_query=mentioned[0] if mentioned else None,
                target_area_m2=target_area,
                scale_factor=1.35 if target_area is None else None,
            ),
        )

    # 5. Check move / reposition closer intent
    if any(k in lower for k in ("move ", "reposition ", "place ")) and "closer to" in lower:
        mentioned = _find_room_mentions_in_layout(prompt, current_layout)
        return ParsedFacilitySpec(
            intent="modify_move",
            raw_prompt=prompt,
            facility=FacilitySpec(name=current_layout.name if current_layout else "Facility"),
            modification=ModificationTarget(
                target_room_query=mentioned[0] if len(mentioned) >= 1 else None,
                secondary_room_query=mentioned[1] if len(mentioned) >= 2 else None,
            ),
        )

    # 6. Check multi-alternative generation intent
    alt_count = 1
    intent: PromptIntent = "generate_single"
    if (
        re.search(
            r"\b(three|3)\s+(?:different\s+|distinct\s+|alternative\s+|candidate\s+)?(?:layout|layouts|option|options|design|designs|facility|facilities|alternative|alternatives)\b",
            lower,
        )
        or "alternatives" in lower
        or "alternative layouts" in lower
    ):
        intent = "generate_alternatives"
        alt_count = 3

    # 6b. Chemical composition & multi-format branching analysis (LCP merger)
    from .composition import build_branching_process_plan, detect_products_and_composition

    products = detect_products_and_composition(prompt)
    if products:
        b_rooms, process_graph, div_summary, _saved, _area_saved = build_branching_process_plan(products)
        if b_rooms:
            fac_title = (
                f"Multi-Product Branching Facility ({', '.join(p.name for p in products[:3])})"
                if len(products) >= 2
                else f"{products[0].name} Cleanroom Facility"
            )
            return ParsedFacilitySpec(
                intent=intent,
                raw_prompt=prompt,
                facility=FacilitySpec(
                    name=fac_title[:120],
                    height=3.8,
                    floors=1,
                    topology="branching_tree",
                    facility_type="Multi-Product Branching Cleanroom",
                ),
                rooms=b_rooms,
                alternative_count=alt_count,
                products=products,
                process_graph=process_graph,
                divergence_summary=div_summary,
            )

    # 7. Extract Facility Parameters
    total_area = _extract_number(r"(?:total\s+area\s*(?:of|:)?\s*|area\s+of\s+)(\d[\d,\.]*)\s*(?:square\s*met(?:re|er)s?|m²|m2|sqm)?", lower)
    if total_area is None:
        total_area = _extract_number(r"(\d[\d,\.]*)\s*(?:square\s*met(?:re|er)s?|m²|m2|sqm)\s+facility", lower)

    dim_match = re.search(r"(\d+(?:\.\d+)?)\s*m?\s*[x×]\s*(\d+(?:\.\d+)?)\s*m?", lower)
    length = float(dim_match.group(1)) if dim_match else None
    width = float(dim_match.group(2)) if dim_match else None
    if length and width and total_area is None:
        total_area = length * width

    height = _extract_number(r"height\s*(?:of|:)?\s*(\d+(?:\.\d+)?)\s*m", lower) or 3.6
    floors_val = _extract_number(r"(\d+)\s+floors?", lower)
    floors = int(floors_val) if floors_val else 1

    # 8. Extract Requested Rooms in order of mention
    found_rooms: list[tuple[int, RoomSpec]] = []
    used_names: set[str] = set()
    for aliases, canonical_name, room_type, iso_cls, default_area, pressure, eq_list in ROOM_CATALOG:
        best_idx = -1
        for alias in aliases:
            pos = lower.find(alias)
            if pos != -1 and (best_idx == -1 or pos < best_idx):
                best_idx = pos
        if best_idx != -1 and canonical_name not in used_names:
            used_names.add(canonical_name)
            found_rooms.append(
                (
                    best_idx,
                    RoomSpec(
                        name=canonical_name,
                        type=room_type,
                        iso_class=iso_cls,
                        area=default_area,
                        pressure_pa=pressure,
                        required_equipment=list(eq_list),
                    ),
                )
            )
    found_rooms.sort(key=lambda x: x[0])
    rooms = [r for _, r in found_rooms]

    # If ISO 5 / cleanroom facility requested without explicit process rooms, populate a cleanroom suite
    dominant_iso = _detect_iso_mention(prompt)
    if len(rooms) == 0:
        if dominant_iso == "ISO 5" or "aseptic" in lower or "sterile" in lower:
            rooms = [
                RoomSpec(name="Raw Material Storage", type="Raw Material Storage", iso_class="CNC", area=64, pressure_pa=5, required_equipment=["storage_tank"]),
                RoomSpec(name="Weighing & Dispensing", type="Weighing and Dispensing", iso_class="ISO 7", area=48, pressure_pa=30),
                RoomSpec(name="Compounding Suite", type="Compounding", iso_class="ISO 7", area=64, pressure_pa=30, required_equipment=["mixing_vessel"]),
                RoomSpec(name="Aseptic Filling", type="Aseptic Filling", iso_class="ISO 5", area=80, pressure_pa=45, required_equipment=["filling_machine"]),
                RoomSpec(name="Packaging", type="Packaging", iso_class="ISO 8", area=56, pressure_pa=15, required_equipment=["packaging_machine"]),
                RoomSpec(name="Quality Control", type="Quality Control", iso_class="ISO 8", area=48, pressure_pa=15),
            ]
        else:
            # Standard OSD + Cleanroom manufacturing baseline
            rooms = [
                RoomSpec(name="Raw Material Storage", type="Raw Material Storage", iso_class="CNC", area=80, pressure_pa=5, required_equipment=["storage_tank"]),
                RoomSpec(name="Weighing & Dispensing", type="Weighing and Dispensing", iso_class="ISO 8", area=48, pressure_pa=20),
                RoomSpec(name="Granulation", type="Granulation", iso_class="ISO 8", area=64, pressure_pa=15, required_equipment=["granulator"]),
                RoomSpec(name="Compression", type="Compression", iso_class="ISO 7", area=64, pressure_pa=30, required_equipment=["tablet_press"]),
                RoomSpec(name="Coating", type="Coating", iso_class="ISO 7", area=64, pressure_pa=30, required_equipment=["coating_machine"]),
                RoomSpec(name="Packaging", type="Packaging", iso_class="ISO 8", area=64, pressure_pa=15, required_equipment=["packaging_machine"]),
                RoomSpec(name="Quality Control", type="Quality Control", iso_class="ISO 8", area=48, pressure_pa=15),
            ]

    # Ensure supporting airlocks / corridor / change room / utility are present for classified facilities
    types_present = {r.type for r in rooms}
    if "MAL" not in types_present:
        rooms.append(RoomSpec(name="MAL-01", type="MAL", iso_class="ISO 8", area=24, pressure_pa=15))
    if "PAL" not in types_present:
        rooms.append(RoomSpec(name="PAL-01", type="PAL", iso_class="ISO 7", area=24, pressure_pa=25))
    if "Change Room" not in types_present:
        rooms.append(RoomSpec(name="Change Room", type="Change Room", iso_class="ISO 8", area=32, pressure_pa=15))
    if "Utility Room" not in types_present:
        rooms.append(RoomSpec(name="Utility & HVAC Room", type="Utility Room", iso_class="CNC", area=48, pressure_pa=0, required_equipment=["hvac_unit"]))

    # Link process adjacency sequentially across non-support rooms
    process_rooms = [r for r in rooms if r.type not in ("MAL", "PAL", "Change Room", "Utility Room", "Clean Corridor")]
    for idx in range(len(process_rooms) - 1):
        process_rooms[idx].adjacent_to.append(process_rooms[idx + 1].name)

    # Scale room areas proportionally if total_area was explicitly requested
    missing_notes: list[str] = []
    if total_area and total_area > 0:
        # Reserve ~14% for central clean corridor spine
        target_rooms_area = total_area * 0.86
        current_sum = sum(r.area for r in rooms)
        if current_sum > 0:
            scale = target_rooms_area / current_sum
            for r in rooms:
                r.area = round(max(16.0, r.area * scale), 1)
    else:
        missing_notes.append("Total facility area not specified; sized rooms from standard process defaults.")

    facility_name = "ISO 5 Cleanroom Facility" if dominant_iso == "ISO 5" else "Pharmaceutical Manufacturing Facility"
    if "osd" in lower or "tablet" in lower or "granulation" in lower:
        facility_name = "OSD Pharmaceutical Manufacturing Facility"

    chosen_topology = "linear_spine"
    if dominant_iso == "ISO 5" or "aseptic" in lower or "sterile" in lower or "central" in lower:
        chosen_topology = "central_core"
    elif "dual" in lower or "segregat" in lower or "corridor" in lower:
        chosen_topology = "dual_corridor"
    elif "compact" in lower or "lab" in lower or "pilot" in lower or (total_area and total_area < 550):
        chosen_topology = "compact_grid"
    elif "u-shape" in lower or "u shape" in lower or "wing" in lower:
        chosen_topology = "u_shape"

    return ParsedFacilitySpec(
        intent=intent,
        raw_prompt=prompt,
        facility=FacilitySpec(
            name=facility_name,
            total_area=total_area,
            length=length,
            width=width,
            height=height,
            floors=floors,
            topology=chosen_topology,  # type: ignore[arg-type]
        ),
        rooms=rooms,
        constraints=ConstraintSpec(
            avoid_room_overlap=True,
            respect_room_adjacency=True,
            maintain_equipment_clearance=True,
            enforce_pressure_zoning=True,
            preserve_external_dimensions=preserve_ext,
        ),
        missing_info_notes=missing_notes,
        alternative_count=alt_count,
    )
