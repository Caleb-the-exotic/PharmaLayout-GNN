from __future__ import annotations

import re
from typing import Literal, cast

from ..schemas import (
    BranchFlowStyle,
    EquipmentCategory,
    IsoClass,
    LineRole,
    ProcessEdge,
    ProcessModifier,
    ProcessNode,
    ProductCategory,
    ProductFormula,
    RoomType,
)
from .schemas import RoomSpec

# Common pharmaceutical brand -> normalized API signature mapping
BRAND_API_ALIASES: dict[str, list[str]] = {
    "dolo-650": ["paracetamol"],
    "dolo 650": ["paracetamol"],
    "dolo": ["paracetamol"],
    "calpol": ["paracetamol"],
    "crocin": ["paracetamol"],
    "tylenol": ["paracetamol"],
    "acetaminophen": ["paracetamol"],
    "paracetamol": ["paracetamol"],
    "combiflam": ["paracetamol", "ibuprofen"],
    "ibuprofen": ["ibuprofen"],
    "brufen": ["ibuprofen"],
    "aspirin": ["aspirin"],
    "amoxicillin": ["amoxicillin"],
    "azithromycin": ["azithromycin"],
    "metformin": ["metformin"],
    "cetirizine": ["cetirizine"],
}

# Stage template: (stage_name, room_type, iso_class, area_m2, pressure_pa, equipment)
StageDef = tuple[str, RoomType, IsoClass, float, float, list[EquipmentCategory]]

UPSTREAM_TABLET: list[StageDef] = [
    ("Weighing & Dispensing", "Weighing and Dispensing", "ISO 8", 48.0, 20.0, []),
    ("Wet Granulation", "Granulation", "ISO 8", 64.0, 15.0, ["granulator"]),
    ("Drying", "Drying", "ISO 8", 56.0, 15.0, ["dryer"]),
    ("Blending & Mixing", "Mixing", "ISO 7", 56.0, 28.0, ["mixing_vessel"]),
]

UPSTREAM_LIQUID: list[StageDef] = [
    ("Weighing & Dispensing", "Weighing and Dispensing", "ISO 8", 48.0, 20.0, []),
    ("Liquid Compounding", "Liquid Compounding", "ISO 7", 68.0, 30.0, ["mixing_vessel", "storage_tank"]),
]

UPSTREAM_BANDAGE: list[StageDef] = [
    ("Substrate & API Prep", "Weighing and Dispensing", "ISO 8", 48.0, 20.0, []),
    ("Bandage Coating & Slitting", "Bandage Coating & Slitting", "ISO 7", 72.0, 28.0, ["coating_machine"]),
]

DOWNSTREAM_TABLET_CORE: StageDef = ("Compression", "Compression", "ISO 7", 60.0, 30.0, ["tablet_press"])
DOWNSTREAM_LIQUID_FILL: StageDef = ("Bottle Washing & Filling", "Bottle Washing & Filling", "ISO 7", 72.0, 32.0, ["filling_machine"])
DOWNSTREAM_BANDAGE_STERILE: StageDef = ("Sterilization & Pouching", "Aseptic Filling", "ISO 7", 64.0, 35.0, ["autoclave"])


def _canonical_base_key(apis: list[str], category: ProductCategory) -> str:
    if apis:
        return f"{category}:{'+'.join(sorted(set(apis)))}"
    return f"{category}:generic"


def detect_products_and_composition(prompt: str) -> list[ProductFormula]:
    lower = prompt.lower()
    products: list[ProductFormula] = []
    seen_names: set[str] = set()

    def add_product(
        name: str,
        category: ProductCategory,
        apis: list[str],
        modifiers: list[ProcessModifier],
        packaging: str,
    ) -> None:
        key = name.lower()
        if key in seen_names:
            return
        seen_names.add(key)
        base_key = _canonical_base_key(apis, category)
        products.append(
            ProductFormula(
                name=name,
                product_category=category,
                apis=sorted(set(apis)),
                shared_base_key=base_key,
                process_modifiers=modifiers,
                packaging_type=packaging,
            )
        )

    has_heating = any(k in lower for k in ("heat", "heating", "curing", "cured", "thermal"))
    has_cooling = any(k in lower for k in ("cool", "cooling", "chilled", "cold", "gel cap", "gel-cap"))
    has_coating = any(k in lower for k in ("coat", "coated", "coating", "film coat"))
    has_extra_chem = any(
        k in lower
        for k in ("ibuprofen", "combo", "combination", "flavor", "flavour", "extra api", "extra chemical", "additive")
    )
    has_bottle = any(k in lower for k in ("bottle", "liquid", "syrup", "suspension", "oral solution", "pediatric syrup"))
    has_bandage = any(k in lower for k in ("bandage", "dressing", "gauze", "adhesive pad", "medicated bandage"))
    has_tablet = any(k in lower for k in ("tablet", "osd", "dolo", "calpol", "crocin", "paracetamol", "pill", "gel cap", "capsule"))

    # Specific multi-product patterns
    if "dolo" in lower and "paracetamol" in lower:
        dolo_mods: list[ProcessModifier] = ["custom_packaging"]
        para_mods: list[ProcessModifier] = ["custom_packaging"]
        if "ibuprofen" in lower or "combo" in lower or "combiflam" in lower:
            add_product(
                "Dolo-650",
                "tablet",
                ["paracetamol"],
                ["custom_packaging"],
                "Blister Pack",
            )
            add_product(
                "Paracetamol 500mg",
                "tablet",
                ["paracetamol"],
                ["custom_packaging"],
                "Strip Pack",
            )
            add_product(
                "Ibuprofen-Paracetamol Combo",
                "tablet",
                ["paracetamol", "ibuprofen"],
                ["extra_chemical", "custom_packaging"],
                "Combo Blister Pack",
            )
        elif has_bottle:
            add_product("Dolo-650 Tablet", "tablet", ["paracetamol"], dolo_mods, "Blister Pack")
            add_product("Paracetamol Syrup", "bottle_liquid", ["paracetamol"], ["extra_chemical", "custom_packaging"], "HDPE Bottle")
        else:
            add_product("Dolo-650", "tablet", ["paracetamol"], dolo_mods, "Blister Pack")
            add_product("Paracetamol 500mg", "tablet", ["paracetamol"], para_mods, "Strip Pack")
        return products

    if ("heating" in lower or "heat" in lower or "coated" in lower) and (
        "cooling" in lower or "cool" in lower or "gel" in lower or "cold" in lower
    ):
        apis = _extract_apis_from_text(lower) or ["paracetamol"]
        add_product(
            f"{apis[0].title()} Heated/Coated Tablet",
            "tablet",
            apis,
            ["heating", "coating", "custom_packaging"],
            "Blister Pack",
        )
        add_product(
            f"{apis[0].title()} Cooled Gel Cap",
            "capsule",
            apis,
            ["cooling", "custom_packaging"],
            "Bottle / Alu-Alu Pack",
        )
        return products

    # Multi-format scope: tablets, liquid bottles, bandages
    format_count = sum([1 if has_tablet else 0, 1 if has_bottle else 0, 1 if has_bandage else 0])
    if format_count >= 2 or has_bandage or has_bottle:
        apis = _extract_apis_from_text(lower) or ["paracetamol"]
        if has_tablet:
            mods: list[ProcessModifier] = []
            if has_heating:
                mods.append("heating")
            if has_coating:
                mods.append("coating")
            mods.append("custom_packaging")
            add_product("OSD Tablets", "tablet", apis, mods, "Blister Pack")
        if has_bottle:
            mods_l: list[ProcessModifier] = []
            if has_cooling:
                mods_l.append("cooling")
            if has_extra_chem:
                mods_l.append("extra_chemical")
            mods_l.append("custom_packaging")
            add_product("Liquid Bottles", "bottle_liquid", apis, mods_l, "HDPE Bottle")
        if has_bandage:
            mods_b: list[ProcessModifier] = ["coating", "custom_packaging"]
            if has_heating:
                mods_b.append("heating")
            add_product("Medicated Bandages", "bandage_dressing", ["antiseptic"], mods_b, "Sterile Pouch")
        if len(products) >= 1:
            return products

    # Check brand-level matches (single/combo products)
    detected_brands: list[tuple[str, list[str]]] = []
    for brand, apis in BRAND_API_ALIASES.items():
        if re.search(rf"\b{re.escape(brand)}\b", lower):
            detected_brands.append((brand, apis))

    if len(detected_brands) >= 2:
        unique_api_sets: set[tuple[str, ...]] = set()
        for brand, apis in detected_brands:
            api_key = tuple(sorted(apis))
            if api_key in unique_api_sets and len(products) >= 2:
                continue
            unique_api_sets.add(api_key)
            mods = []
            if len(apis) > 1 or has_extra_chem:
                mods.append("extra_chemical")
            if has_heating:
                mods.append("heating")
            if has_cooling:
                mods.append("cooling")
            if has_coating:
                mods.append("coating")
            mods.append("custom_packaging")
            pkg = "Strip Pack" if len(products) % 2 == 1 else "Blister Pack"
            add_product(brand.title(), "tablet", apis, mods, pkg)
        if len(products) >= 2:
            return products

    return []


def _extract_apis_from_text(lower: str) -> list[str]:
    apis: list[str] = []
    for alias, vals in BRAND_API_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", lower):
            for v in vals:
                if v not in apis:
                    apis.append(v)
    return apis


def _is_multi_product_or_format(products: list[ProductFormula]) -> bool:
    if len(products) >= 2:
        return True
    if len(products) == 1 and products[0].product_category in ("bottle_liquid", "bandage_dressing"):
        return True
    return False


def _product_stage_sequence(p: ProductFormula) -> list[tuple[str, RoomType, IsoClass, float, float, list[EquipmentCategory], str | None]]:
    seq: list[tuple[str, RoomType, IsoClass, float, float, list[EquipmentCategory], str | None]] = []
    if p.product_category == "bottle_liquid":
        for s in UPSTREAM_LIQUID:
            seq.append((*s, None))
        if "extra_chemical" in p.process_modifiers:
            seq.append(("Flavor & Extra API Prep", "Compounding", "ISO 7", 48.0, 30.0, ["mixing_vessel"], "+Extra API"))
        if "cooling" in p.process_modifiers:
            seq.append(("Cold Stabilization", "Cold/Cooling Stabilization Room", "ISO 7", 48.0, 28.0, ["storage_tank"], "Cooling Zone"))
        seq.append((*DOWNSTREAM_LIQUID_FILL, None))
        seq.append((f"Bottle Packaging ({p.packaging_type})", "Secondary Packaging (Blister/Strip/Bottle)", "ISO 8", 52.0, 15.0, ["packaging_machine"], "Packaging Split"))
    elif p.product_category == "bandage_dressing":
        for s in UPSTREAM_BANDAGE:
            seq.append((*s, None))
        if "heating" in p.process_modifiers:
            seq.append(("Adhesive Thermal Curing", "Thermal Heating/Curing Room", "ISO 7", 48.0, 28.0, ["dryer"], "Heating Zone"))
        seq.append((*DOWNSTREAM_BANDAGE_STERILE, None))
        seq.append((f"Pouch Packaging ({p.packaging_type})", "Secondary Packaging (Blister/Strip/Bottle)", "ISO 8", 48.0, 15.0, ["packaging_machine"], "Packaging Split"))
    else:
        for s in UPSTREAM_TABLET:
            seq.append((*s, None))
        if "extra_chemical" in p.process_modifiers:
            seq.append(("Extra API Blending", "Compounding", "ISO 7", 48.0, 30.0, ["mixing_vessel"], "+Extra API"))
        if "heating" in p.process_modifiers:
            seq.append(("Thermal Heating/Curing", "Thermal Heating/Curing Room", "ISO 7", 48.0, 28.0, ["dryer"], "Heating Zone"))
        if "cooling" in p.process_modifiers:
            seq.append(("Cooling Stabilization", "Cold/Cooling Stabilization Room", "ISO 7", 48.0, 28.0, ["storage_tank"], "Cooling Zone"))
        if "coating" in p.process_modifiers:
            seq.append(("Film Coating", "Coating", "ISO 7", 52.0, 30.0, ["coating_machine"], "Coating"))
        seq.append((*DOWNSTREAM_TABLET_CORE, None))
        seq.append((f"{p.name} ({p.packaging_type})", "Secondary Packaging (Blister/Strip/Bottle)", "ISO 8", 48.0, 15.0, ["packaging_machine"], "Packaging Split"))
    return seq


def build_branching_process_plan(
    products: list[ProductFormula],
) -> tuple[list[RoomSpec], dict[str, object], str, int, float]:
    """
    Runs Longest Common Prefix (LCP) process merging across products to generate:
      - rooms: list[RoomSpec] tagged with line_role, served_products, thermal_or_chemical_tag, is_divergence_point
      - process_graph: {"nodes": [...], "edges": [...]}
      - divergence_summary: human-readable summary
      - shared_rooms_saved: count of duplicate upstream rooms eliminated
      - estimated_area_saved_m2: approximate area consolidated by sharing upstream stages
    """
    if not _is_multi_product_or_format(products):
        return [], {"nodes": [], "edges": []}, "", 0, 0.0

    sequences = {p.name: _product_stage_sequence(p) for p in products}
    prod_names = [p.name for p in products]

    # Longest common prefix of (stage_name, room_type) across all products
    min_len = min(len(sequences[n]) for n in prod_names)
    lcp_len = 0
    for idx in range(min_len):
        key0 = (sequences[prod_names[0]][idx][0], sequences[prod_names[0]][idx][1])
        if all((sequences[n][idx][0], sequences[n][idx][1]) == key0 for n in prod_names[1:]):
            lcp_len += 1
        else:
            break

    rooms: list[RoomSpec] = []
    nodes: list[ProcessNode] = []
    edges: list[ProcessEdge] = []

    shared_rooms_saved = max(0, lcp_len * (len(products) - 1))
    estimated_area_saved = 0.0

    # 1. Shared Upstream Rooms (LCP trunk)
    last_shared_node_id: str | None = None
    first_seq = sequences[prod_names[0]]
    for idx in range(lcp_len):
        st_name, r_type, iso_cls, area, pa, eq, _tag = first_seq[idx]
        node_id = f"node-up-{idx + 1}"
        estimated_area_saved += area * max(0, len(products) - 1)
        rooms.append(
            RoomSpec(
                name=st_name,
                type=r_type,
                iso_class=iso_cls,
                area=area,
                pressure_pa=pa,
                required_equipment=list(eq),
                line_role="shared_upstream",
                served_products=list(prod_names),
                thermal_or_chemical_tag="Shared Upstream",
                is_divergence_point=False,
            )
        )
        nodes.append(
            ProcessNode(
                node_id=node_id,
                stage_name=st_name,
                room_type=r_type,
                is_shared=True,
                served_products=list(prod_names),
                is_divergence_point=False,
            )
        )
        if last_shared_node_id:
            edges.append(
                ProcessEdge(
                    from_node_id=last_shared_node_id,
                    to_node_id=node_id,
                    flow_type="shared_upstream",
                    product_names=list(prod_names),
                    branch_style="shared_upstream",
                )
            )
        last_shared_node_id = node_id

    # 2. Divergence Distribution Hub
    hub_node_id: str | None = None
    if len(products) >= 2:
        hub_node_id = "node-hub"
        hub_name = "Divergence Distribution Hub"
        rooms.append(
            RoomSpec(
                name=hub_name,
                type="Divergence Distribution Hub",
                iso_class="ISO 7",
                area=48.0,
                pressure_pa=32.0,
                required_equipment=[],
                line_role="divergence_hub",
                served_products=list(prod_names),
                thermal_or_chemical_tag="Divergence Point",
                is_divergence_point=True,
            )
        )
        nodes.append(
            ProcessNode(
                node_id=hub_node_id,
                stage_name=hub_name,
                room_type="Divergence Distribution Hub",
                is_shared=True,
                served_products=list(prod_names),
                is_divergence_point=True,
                modifier_applied="branch_split",
            )
        )
        if last_shared_node_id:
            edges.append(
                ProcessEdge(
                    from_node_id=last_shared_node_id,
                    to_node_id=hub_node_id,
                    flow_type="shared_upstream",
                    product_names=list(prod_names),
                    branch_style="shared_upstream",
                )
            )

    # 3. Branched Downstream Wings per product
    branch_roles: list[LineRole] = ["branch_a", "branch_b", "branch_c"]
    branch_descriptions: list[str] = []

    for p_idx, p in enumerate(products):
        b_role = branch_roles[p_idx % len(branch_roles)]
        tail = sequences[p.name][lcp_len:]
        prev_id = hub_node_id or last_shared_node_id

        # Pick branch style for edges
        branch_style: BranchFlowStyle = "packaging_split"
        if "extra_chemical" in p.process_modifiers:
            branch_style = "extra_chemical"
        elif "heating" in p.process_modifiers:
            branch_style = "heating"
        elif "cooling" in p.process_modifiers:
            branch_style = "cooling"

        # Insert MAL isolation airlock before extra_chemical / heating / cooling branch
        if len(products) >= 2 and branch_style in ("extra_chemical", "heating", "cooling"):
            al_name = f"MAL-{p.name.split()[0][:6].upper()}"
            al_node_id = f"node-mal-{p_idx + 1}"
            rooms.append(
                RoomSpec(
                    name=al_name,
                    type="MAL",
                    iso_class="ISO 8",
                    area=24.0,
                    pressure_pa=18.0,
                    required_equipment=[],
                    line_role=b_role,
                    served_products=[p.name],
                    thermal_or_chemical_tag="Contamination Barrier",
                    is_divergence_point=False,
                )
            )
            nodes.append(
                ProcessNode(
                    node_id=al_node_id,
                    stage_name=al_name,
                    room_type="MAL",
                    is_shared=False,
                    served_products=[p.name],
                    modifier_applied="airlock_isolation",
                )
            )
            if prev_id:
                edges.append(
                    ProcessEdge(
                        from_node_id=prev_id,
                        to_node_id=al_node_id,
                        flow_type="branched_downstream",
                        product_names=[p.name],
                        branch_style=branch_style,
                    )
                )
            prev_id = al_node_id

        branch_stage_labels: list[str] = []
        for s_idx, (st_name, r_type, iso_cls, area, pa, eq, tag) in enumerate(tail):
            node_id = f"node-b{p_idx + 1}-{s_idx + 1}"
            effective_role: LineRole = "packaging" if r_type == "Secondary Packaging (Blister/Strip/Bottle)" else b_role
            rooms.append(
                RoomSpec(
                    name=st_name,
                    type=r_type,
                    iso_class=iso_cls,
                    area=area,
                    pressure_pa=pa,
                    required_equipment=list(eq),
                    line_role=effective_role,
                    served_products=[p.name],
                    thermal_or_chemical_tag=tag,
                    is_divergence_point=False,
                )
            )
            nodes.append(
                ProcessNode(
                    node_id=node_id,
                    stage_name=st_name,
                    room_type=r_type,
                    is_shared=False,
                    served_products=[p.name],
                    modifier_applied=tag,
                )
            )
            if prev_id:
                edge_flow = "packaging_split" if effective_role == "packaging" else "branched_downstream"
                edges.append(
                    ProcessEdge(
                        from_node_id=prev_id,
                        to_node_id=node_id,
                        flow_type=cast(
                            Literal["shared_upstream", "branched_downstream", "packaging_split"],
                            edge_flow,
                        ),
                        product_names=[p.name],
                        branch_style="packaging_split" if effective_role == "packaging" else branch_style,
                    )
                )
            prev_id = node_id
            branch_stage_labels.append(st_name)

        branch_descriptions.append(f"{p.name}: {' -> '.join(branch_stage_labels)}")

    # Add shared QC & Utility support rooms
    rooms.append(
        RoomSpec(
            name="Quality Control",
            type="Quality Control",
            iso_class="ISO 8",
            area=48.0,
            pressure_pa=15.0,
            required_equipment=[],
            line_role="packaging",
            served_products=list(prod_names),
        )
    )
    rooms.append(
        RoomSpec(
            name="Utility & HVAC Room",
            type="Utility Room",
            iso_class="CNC",
            area=56.0,
            pressure_pa=0.0,
            required_equipment=["hvac_unit"],
            served_products=list(prod_names),
        )
    )

    shared_names = [first_seq[i][0] for i in range(lcp_len)]
    if shared_names:
        summary = (
            f"Shared upstream ({' -> '.join(shared_names)}) serves {', '.join(prod_names)}, "
            f"saving {shared_rooms_saved} duplicate room(s) (~{round(estimated_area_saved, 0):.0f} m²). "
            f"Branches split at Divergence Distribution Hub: {'; '.join(branch_descriptions)}."
        )
    else:
        summary = (
            f"Multi-format parallel wings created for {', '.join(prod_names)}: "
            f"{'; '.join(branch_descriptions)}."
        )

    process_graph = {
        "nodes": [n.model_dump() for n in nodes],
        "edges": [e.model_dump() for e in edges],
    }
    return rooms, process_graph, summary, shared_rooms_saved, round(estimated_area_saved, 1)
