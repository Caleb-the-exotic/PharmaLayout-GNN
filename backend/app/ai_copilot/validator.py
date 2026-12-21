from __future__ import annotations

import math

from ..schemas import CanonicalLayoutSchema, EquipmentSchema, RoomSchema
from .schemas import GenerationMetrics, ParsedFacilitySpec, ValidationItem, ValidationReport

ISO_RANK = {"ISO 5": 5, "ISO 6": 6, "ISO 7": 7, "ISO 8": 8, "CNC": 9}
PRODUCTION_TYPES = {
    "Weighing and Dispensing",
    "Compounding",
    "Mixing",
    "Granulation",
    "Drying",
    "Compression",
    "Coating",
    "Aseptic Filling",
    "Packaging",
}


def _rooms_overlap(a: RoomSchema, b: RoomSchema, eps: float = 1e-3) -> bool:
    return (
        a.x < b.x + b.length - eps
        and a.x + a.length > b.x + eps
        and a.y < b.y + b.width - eps
        and a.y + a.width > b.y + eps
    )


def _equipment_clearance_ok(eq: EquipmentSchema, room: RoomSchema) -> bool:
    margin = max(eq.maintenanceClearance, eq.operatorClearance)
    return (
        eq.x - margin >= room.x - 1e-3
        and eq.x + eq.length + margin <= room.x + room.length + 1e-3
        and eq.y - margin >= room.y - 1e-3
        and eq.y + eq.width + margin <= room.y + room.width + 1e-3
    )


def compute_flow_distance(layout: CanonicalLayoutSchema, flow_type: str) -> float:
    total = 0.0
    for flow in layout.flowRoutes:
        if flow.type != flow_type:
            continue
        for i in range(len(flow.points) - 1):
            p1 = flow.points[i]
            p2 = flow.points[i + 1]
            total += math.hypot(p2.x - p1.x, p2.y - p1.y)
    return round(total, 2)


def validate_spec_feasibility(spec: ParsedFacilitySpec) -> list[ValidationItem]:
    items: list[ValidationItem] = []
    sum_room_area = sum(r.area for r in spec.rooms)
    if spec.facility.length and spec.facility.width:
        footprint = spec.facility.length * spec.facility.width
        if sum_room_area > footprint * 1.02:
            items.append(
                ValidationItem(
                    category="geometry",
                    severity="WARNING",
                    title="Facility Footprint Tight",
                    detail=(
                        f"Requested rooms total {sum_room_area:.1f} m², exceeding specified "
                        f"{footprint:.1f} m² footprint; corridor/room proportions adjusted."
                    ),
                )
            )
    return items


def evaluate_layout_engineering(layout: CanonicalLayoutSchema) -> tuple[GenerationMetrics, ValidationReport]:
    items: list[ValidationItem] = []
    room_map = {r.id: r for r in layout.rooms}

    # 1. Geometry Validation (overlaps & bounding utilization)
    overlaps = 0
    for i in range(len(layout.rooms)):
        for j in range(i + 1, len(layout.rooms)):
            if _rooms_overlap(layout.rooms[i], layout.rooms[j]):
                overlaps += 1
                items.append(
                    ValidationItem(
                        category="geometry",
                        severity="FAIL",
                        title="Room Overlap Detected",
                        detail=f'"{layout.rooms[i].name}" overlaps with "{layout.rooms[j].name}".',
                        affected_room_ids=[layout.rooms[i].id, layout.rooms[j].id],
                    )
                )
    if overlaps == 0:
        items.append(
            ValidationItem(
                category="geometry",
                severity="PASS",
                title="Geometry Validation",
                detail=f"All {len(layout.rooms)} rooms have valid non-overlapping geometry in metres.",
            )
        )

    # 2. Spatial Constraint Validation (equipment clearances & adjacency)
    clearance_violations = 0
    for eq in layout.equipment:
        rm = room_map.get(eq.roomId)
        if not rm or (not eq.allowOutsideRoom and not _equipment_clearance_ok(eq, rm)):
            clearance_violations += 1
            items.append(
                ValidationItem(
                    category="spatial_constraint",
                    severity="WARNING",
                    title="Equipment Clearance Encroachment",
                    detail=f'"{eq.name}" clearance envelope encroaches on "{rm.name if rm else eq.roomId}" walls.',
                    affected_room_ids=[eq.roomId] if rm else [],
                )
            )
    if clearance_violations == 0:
        items.append(
            ValidationItem(
                category="spatial_constraint",
                severity="PASS",
                title="Equipment Clearances",
                detail=f"All {len(layout.equipment)} equipment items fit within their rooms with required clearances.",
            )
        )

    # 3. ISO Classification Assignment (distinguished from regulatory certification)
    iso_counts: dict[str, int] = {}
    for r in layout.rooms:
        iso_counts[r.isoClass] = iso_counts.get(r.isoClass, 0) + 1
    iso_summary = ", ".join(f"{k}: {v}" for k, v in sorted(iso_counts.items()))
    items.append(
        ValidationItem(
            category="iso_classification",
            severity="PASS",
            title="ISO Classification Assignment",
            detail=(
                f"Assigned zones ({iso_summary}). Note: assigned ISO labels are design targets "
                "and do not represent verified ISO 14644 qualification."
            ),
        )
    )

    # 4. Pressure Zoning Validation
    pressure_issues = 0
    for conn in layout.connections:
        ra = room_map.get(conn.fromRoomId)
        rb = room_map.get(conn.toRoomId)
        if not ra or not rb:
            continue
        rank_a = ISO_RANK.get(ra.isoClass, 9)
        rank_b = ISO_RANK.get(rb.isoClass, 9)
        if rank_a != rank_b:
            cleaner = ra if rank_a < rank_b else rb
            dirtier = rb if rank_a < rank_b else ra
            if cleaner.pressurePa <= dirtier.pressurePa:
                pressure_issues += 1
                items.append(
                    ValidationItem(
                        category="pressure_zoning",
                        severity="FAIL",
                        title="Pressure Cascade Inversion",
                        detail=(
                            f'"{cleaner.name}" ({cleaner.isoClass}, {cleaner.pressurePa} Pa) '
                            f'must be higher than "{dirtier.name}" ({dirtier.isoClass}, {dirtier.pressurePa} Pa).'
                        ),
                        affected_room_ids=[cleaner.id, dirtier.id],
                    )
                )
    if pressure_issues == 0:
        items.append(
            ValidationItem(
                category="pressure_zoning",
                severity="PASS",
                title="Pressure Zoning Validation",
                detail="All connected cleanroom transitions maintain positive pressure cascade.",
            )
        )

    # 4b. Graph Connectivity / Reachability Check (BFS from Clean Corridor / Hub)
    if len(layout.rooms) >= 2:
        adj_map: dict[str, set[str]] = {r.id: set() for r in layout.rooms}
        for conn in layout.connections:
            if conn.fromRoomId in adj_map and conn.toRoomId in adj_map:
                adj_map[conn.fromRoomId].add(conn.toRoomId)
                adj_map[conn.toRoomId].add(conn.fromRoomId)
        for dr in layout.doors:
            if dr.roomId in adj_map and dr.connectedRoomId and dr.connectedRoomId in adj_map:
                adj_map[dr.roomId].add(dr.connectedRoomId)
                adj_map[dr.connectedRoomId].add(dr.roomId)
        root_rm = next(
            (r for r in layout.rooms if r.type == "Clean Corridor"),
            next((r for r in layout.rooms if r.type == "Divergence Distribution Hub"), layout.rooms[0]),
        )
        visited = {root_rm.id}
        q = [root_rm.id]
        while q:
            cur = q.pop(0)
            for nb in adj_map.get(cur, ()):
                if nb not in visited:
                    visited.add(nb)
                    q.append(nb)
        unreachable = [r for r in layout.rooms if r.id not in visited]
        if unreachable:
            items.append(
                ValidationItem(
                    category="spatial_constraint",
                    severity="WARNING",
                    title="Unreachable / Doorless Room Detected",
                    detail=f"Unreachable from main corridor: {', '.join(r.name for r in unreachable)}.",
                    affected_room_ids=[r.id for r in unreachable],
                )
            )
        else:
            items.append(
                ValidationItem(
                    category="spatial_constraint",
                    severity="PASS",
                    title="Full Facility Connectivity",
                    detail=f"All {len(layout.rooms)} rooms are reachable via doors/corridors from {root_rm.name}.",
                )
            )

    # 5. Branching & Cross-Contamination Validation + Shared Upstream Efficiency
    branch_crossings = 0
    for conn in layout.connections:
        ra = room_map.get(conn.fromRoomId)
        rb = room_map.get(conn.toRoomId)
        if not ra or not rb:
            continue
        ta = (ra.thermalOrChemicalTag or "").lower()
        tb = (rb.thermalOrChemicalTag or "").lower()
        # Extra chemical branch directly touching shared upstream without airlock/hub buffer
        is_direct_chem = (
            ("extra api" in ta and rb.lineRole == "shared_upstream")
            or ("extra api" in tb and ra.lineRole == "shared_upstream")
        )
        if is_direct_chem and ra.type not in ("MAL", "PAL", "Divergence Distribution Hub") and rb.type not in ("MAL", "PAL", "Divergence Distribution Hub"):
            items.append(
                ValidationItem(
                    category="branching_contamination",
                    severity="WARNING",
                    title="Missing Airlock Before Extra-Chemical Branch",
                    detail=f'"{ra.name}" connects directly to "{rb.name}" without a MAL/hub buffer.',
                    affected_room_ids=[ra.id, rb.id],
                )
            )
        # Heating room directly adjacent to cooling room without buffer
        if (
            ra.type == "Thermal Heating/Curing Room" and rb.type == "Cold/Cooling Stabilization Room"
        ) or (
            rb.type == "Thermal Heating/Curing Room" and ra.type == "Cold/Cooling Stabilization Room"
        ):
            items.append(
                ValidationItem(
                    category="branching_contamination",
                    severity="WARNING",
                    title="Direct Thermal Conflict (Heating vs Cooling)",
                    detail=f'"{ra.name}" is directly connected to "{rb.name}" without a thermal buffer corridor.',
                    affected_room_ids=[ra.id, rb.id],
                )
            )

    # Check direct bounding-box adjacency between heating and cooling rooms
    for i in range(len(layout.rooms)):
        for j in range(i + 1, len(layout.rooms)):
            ra, rb = layout.rooms[i], layout.rooms[j]
            is_thermal_pair = (
                ra.type == "Thermal Heating/Curing Room" and rb.type == "Cold/Cooling Stabilization Room"
            ) or (
                rb.type == "Thermal Heating/Curing Room" and ra.type == "Cold/Cooling Stabilization Room"
            )
            if not is_thermal_pair:
                continue
            gap_x = max(0.0, max(ra.x, rb.x) - min(ra.x + ra.length, rb.x + rb.length))
            gap_y = max(0.0, max(ra.y, rb.y) - min(ra.y + ra.width, rb.y + rb.width))
            if gap_x < 0.5 and gap_y < 0.5:
                items.append(
                    ValidationItem(
                        category="branching_contamination",
                        severity="WARNING",
                        title="Adjacent Heating & Cooling Rooms",
                        detail=f'"{ra.name}" and "{rb.name}" share a boundary without thermal buffer separation.',
                        affected_room_ids=[ra.id, rb.id],
                    )
                )

    shared_rooms = [r for r in layout.rooms if r.lineRole == "shared_upstream"]
    n_products = len(layout.products)
    shared_rooms_saved = max(0, len(shared_rooms) * (n_products - 1)) if n_products >= 2 else 0
    estimated_area_saved = (
        round(sum(r.length * r.width for r in shared_rooms) * (n_products - 1), 1)
        if n_products >= 2
        else 0.0
    )
    if shared_rooms_saved > 0:
        items.append(
            ValidationItem(
                category="branching_contamination",
                severity="PASS",
                title="Space & CapEx Efficiency Gain",
                detail=(
                    f"Shared upstream consolidation saved {shared_rooms_saved} duplicate room(s) "
                    f"(~{estimated_area_saved:.0f} m²) across {n_products} products."
                ),
            )
        )

    # 6. Conceptual Regulatory Review Note
    items.append(
        ValidationItem(
            category="regulatory_review",
            severity="WARNING" if (overlaps > 0 or pressure_issues > 0) else "PASS",
            title="Conceptual Rule-Based Review",
            detail=(
                "Conceptual cGMP-oriented topological check complete. Formal regulatory compliance "
                "(cGMP / EU GMP Annex 1 / ISO 14644) requires qualified engineering & QA sign-off."
            ),
        )
    )

    # Metrics
    total_area = round(sum(r.length * r.width for r in layout.rooms), 2)
    if layout.rooms:
        min_x = min(r.x for r in layout.rooms)
        min_y = min(r.y for r in layout.rooms)
        max_x = max(r.x + r.length for r in layout.rooms)
        max_y = max(r.y + r.width for r in layout.rooms)
        bbox_area = max(1.0, (max_x - min_x) * (max_y - min_y))
        utilization = round(min(100.0, (total_area / bbox_area) * 100.0), 1)
    else:
        utilization = 0.0

    airlock_count = sum(1 for r in layout.rooms if r.type in ("MAL", "PAL"))
    corridor_count = sum(1 for r in layout.rooms if r.type == "Clean Corridor")
    prod_count = sum(1 for r in layout.rooms if r.type in PRODUCTION_TYPES)
    mat_dist = compute_flow_distance(layout, "material")
    per_dist = compute_flow_distance(layout, "personnel")
    constraint_violations = overlaps + pressure_issues + clearance_violations

    # Adjacency satisfaction: % of rooms connected to at least 1 other room (excluding Utility)
    classified = [r for r in layout.rooms if r.type != "Utility Room"]
    connected_ids = {c.fromRoomId for c in layout.connections} | {c.toRoomId for c in layout.connections}
    adj_sat = (
        round((sum(1 for r in classified if r.id in connected_ids) / len(classified)) * 100.0, 1)
        if classified
        else 100.0
    )

    metrics = GenerationMetrics(
        total_area_m2=total_area,
        room_count=len(layout.rooms),
        equipment_count=len(layout.equipment),
        airlock_count=airlock_count,
        production_zone_count=prod_count,
        corridor_count=corridor_count,
        spatial_utilization_pct=utilization,
        material_travel_distance_m=mat_dist,
        personnel_travel_distance_m=per_dist,
        clearance_violations=clearance_violations,
        adjacency_satisfaction_pct=adj_sat,
        constraint_violations=constraint_violations,
        shared_rooms_saved=shared_rooms_saved,
        estimated_area_saved_m2=estimated_area_saved,
        branch_crossings=branch_crossings,
    )

    report = ValidationReport(
        feasible=(overlaps == 0 and pressure_issues == 0),
        items=items,
    )
    return metrics, report
