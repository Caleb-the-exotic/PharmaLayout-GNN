from __future__ import annotations

import copy
import math
import uuid
from typing import Literal

from ..schemas import (
    CanonicalLayoutSchema,
    ConnectionSchema,
    DoorSchema,
    EquipmentCategory,
    EquipmentSchema,
    FlowRouteSchema,
    Point2D,
    PressureRuleSchema,
    RoomSchema,
)
from .schemas import ParsedFacilitySpec, RoomSpec
from .validator import compute_flow_distance

TopologyMode = Literal[
    "linear_spine",
    "central_core",
    "dual_corridor",
    "compact_grid",
    "u_shape",
    "branching_tree",
]

EQUIPMENT_SPECS: dict[EquipmentCategory, tuple[str, float, float, float, float, float]] = {
    "mixing_vessel": ("Mixing Vessel", 2.2, 2.2, 2.5, 0.9, 1.1),
    "reactor": ("Reactor", 2.4, 2.4, 2.8, 1.0, 1.2),
    "storage_tank": ("Storage Tank", 2.2, 2.2, 2.6, 0.8, 1.0),
    "autoclave": ("Autoclave", 2.5, 1.8, 2.2, 1.0, 1.2),
    "filling_machine": ("Filling Machine", 4.0, 2.2, 2.3, 1.0, 1.2),
    "tablet_press": ("Tablet Press", 2.0, 2.0, 2.2, 0.8, 1.0),
    "granulator": ("Granulator", 2.4, 2.0, 2.2, 0.9, 1.1),
    "dryer": ("Dryer", 2.6, 2.2, 2.8, 1.0, 1.1),
    "coating_machine": ("Coating Machine", 2.6, 2.2, 2.4, 0.9, 1.1),
    "packaging_machine": ("Packaging Machine", 3.6, 2.0, 2.0, 0.9, 1.1),
    "hvac_unit": ("HVAC Unit", 3.0, 4.2, 2.8, 1.2, 1.0),
}


def _default_rules() -> list[PressureRuleSchema]:
    return [
        PressureRuleSchema(
            id="rule-default-cascade",
            name="Standard Cleanroom Pressure Cascade",
            minDifferentialPa=15.0,
            highCascadeDifferentialPa=30.0,
            maxIsoJumpWithoutAirlock=1,
            airlockRequiredRoomTypes=["Aseptic Filling", "Compounding", "Weighing and Dispensing"],
        )
    ]


def _center(r: RoomSchema) -> Point2D:
    return Point2D(x=round(r.x + r.length / 2.0, 2), y=round(r.y + r.width / 2.0, 2))


def _place_equipment_for_room(room: RoomSchema, eq_cats: list[EquipmentCategory], idx_offset: int) -> list[EquipmentSchema]:
    placed: list[EquipmentSchema] = []
    for i, cat in enumerate(eq_cats):
        label, eq_l, eq_w, eq_h, m_clr, o_clr = EQUIPMENT_SPECS[cat]
        # Fit equipment proportionally if room is narrower
        fit_l = min(eq_l, max(1.2, room.length - 1.2))
        fit_w = min(eq_w, max(1.2, room.width - 1.2))
        ex = round(room.x + (room.length - fit_l) / 2.0, 2)
        ey = round(room.y + (room.width - fit_w) / 2.0, 2)
        placed.append(
            EquipmentSchema(
                id=f"eq-{idx_offset}-{i}-{uuid.uuid4().hex[:4]}",
                name=f"{label} {idx_offset + 1}",
                category=cat,
                roomId=room.id,
                x=ex,
                y=ey,
                length=round(fit_l, 2),
                width=round(fit_w, 2),
                height=eq_h,
                rotation=0.0,
                maintenanceClearance=m_clr,
                operatorClearance=o_clr,
            )
        )
    return placed


def _rebuild_flows_and_doors(
    rooms: list[RoomSchema],
    topology: TopologyMode,
) -> tuple[list[DoorSchema], list[ConnectionSchema], list[FlowRouteSchema]]:
    doors: list[DoorSchema] = []
    connections: list[ConnectionSchema] = []
    corridors = [r for r in rooms if r.type == "Clean Corridor"]
    main_corr = corridors[0] if corridors else None

    for idx, room in enumerate(rooms):
        if room.type in ("Clean Corridor", "Utility Room"):
            continue
        # Connect to closest corridor by y-center
        target_corr = main_corr
        if len(corridors) > 1:
            rc_y = room.y + room.width / 2.0
            target_corr = min(corridors, key=lambda c: abs((c.y + c.width / 2.0) - rc_y))

        if target_corr:
            wall: Literal["north", "south", "east", "west"] = "south" if room.y < target_corr.y else "north"
            door_type: Literal["standard", "interlock", "emergency"] = (
                "interlock" if room.type in ("MAL", "PAL", "Aseptic Filling") else "standard"
            )
            doors.append(
                DoorSchema(
                    id=f"dr-{idx}-{uuid.uuid4().hex[:4]}",
                    roomId=room.id,
                    connectedRoomId=target_corr.id,
                    wall=wall,
                    position=0.5,
                    width=1.2,
                    swingDirection="inward_right",
                    doorType=door_type,
                )
            )
            conn_type: Literal["door", "airlock", "corridor", "pass_through"] = (
                "airlock" if room.type in ("MAL", "PAL") else "corridor"
            )
            connections.append(
                ConnectionSchema(
                    id=f"cn-{idx}-{uuid.uuid4().hex[:4]}",
                    fromRoomId=room.id,
                    toRoomId=target_corr.id,
                    connectionType=conn_type,
                )
            )
            if target_corr.id not in room.connectedRoomIds:
                room.connectedRoomIds.append(target_corr.id)
            if room.id not in target_corr.connectedRoomIds:
                target_corr.connectedRoomIds.append(room.id)

    # Material flow: Raw Material -> MAL -> Process rooms -> Packaging
    mat_rooms = [
        r
        for r in rooms
        if r.type not in ("PAL", "Change Room", "Utility Room", "Clean Corridor", "Quality Control")
    ]
    per_rooms = [r for r in rooms if r.type in ("Change Room", "PAL", "Aseptic Filling", "Compounding", "Quality Control")]

    flow_routes: list[FlowRouteSchema] = []
    if len(mat_rooms) >= 2:
        pts: list[Point2D] = []
        for mr in mat_rooms:
            c = _center(mr)
            if main_corr and topology == "linear_spine" and pts:
                # Route via corridor spine to avoid cutting straight across walls
                pts.append(Point2D(x=c.x, y=round(main_corr.y + main_corr.width / 2.0, 2)))
            pts.append(c)
        flow_routes.append(
            FlowRouteSchema(
                id=f"fl-mat-{uuid.uuid4().hex[:5]}",
                name="Primary Material Flow",
                type="material",
                roomIds=[r.id for r in mat_rooms],
                points=pts,
            )
        )

    if len(per_rooms) >= 2:
        flow_routes.append(
            FlowRouteSchema(
                id=f"fl-per-{uuid.uuid4().hex[:5]}",
                name="Personnel Gowning & Access Flow",
                type="personnel",
                roomIds=[r.id for r in per_rooms],
                points=[_center(r) for r in per_rooms],
            )
        )

    return doors, connections, flow_routes


def synthesize_layout_from_spec(
    spec: ParsedFacilitySpec,
    topology: TopologyMode = "linear_spine",
    group_id: str | None = None,
    alt_label: str | None = None,
) -> CanonicalLayoutSchema:
    layout_id = f"layout-{uuid.uuid4().hex[:8]}"
    height = spec.facility.height or 3.6

    utility_specs = [r for r in spec.rooms if r.type == "Utility Room"]
    support_specs = [r for r in spec.rooms if r.type in ("Change Room", "PAL", "MAL")]
    process_specs = [r for r in spec.rooms if r.type not in ("Utility Room", "Change Room", "PAL", "MAL", "Clean Corridor")]

    if topology == "central_core":
        # Put highest ISO classes first on south/core wing, others on north wing
        iso_order = {"ISO 5": 0, "ISO 6": 1, "ISO 7": 2, "ISO 8": 3, "CNC": 4}
        ordered = sorted(process_specs, key=lambda r: iso_order.get(r.iso_class, 5))
        mid = max(1, len(ordered) // 2)
        north_specs = support_specs[:1] + ordered[mid:]
        south_specs = support_specs[1:] + ordered[:mid]
    elif topology == "dual_corridor":
        mid = max(1, (len(process_specs) + 1) // 2)
        north_specs = [r for r in support_specs if r.type == "MAL"] + process_specs[:mid]
        south_specs = [r for r in support_specs if r.type != "MAL"] + process_specs[mid:]
    else:
        # Linear Spine: raw/dispensing/granulation/compounding north; filling/packaging/QC south
        mid = max(1, (len(process_specs) + 1) // 2)
        north_specs = [r for r in support_specs if r.type == "MAL"] + process_specs[:mid]
        south_specs = [r for r in support_specs if r.type != "MAL"] + process_specs[mid:]

    wing_depth_n = max(6.0, round(math.sqrt(max((r.area for r in north_specs), default=48.0) * 0.85), 1))
    wing_depth_s = max(6.0, round(math.sqrt(max((r.area for r in south_specs), default=48.0) * 0.85), 1))
    corr_width = 3.0

    rooms: list[RoomSchema] = []
    equipment: list[EquipmentSchema] = []
    eq_counter = 0

    def pack_row(row_specs: list[RoomSpec], y_pos: float, depth: float, start_x: float = 0.0) -> float:
        nonlocal eq_counter
        cur_x = start_x
        for rs in row_specs:
            rm_len = max(3.5, round(rs.area / depth, 2))
            rm_id = f"rm-{uuid.uuid4().hex[:6]}"
            rm = RoomSchema(
                id=rm_id,
                name=rs.name,
                type=rs.type,
                x=round(cur_x, 2),
                y=round(y_pos, 2),
                length=rm_len,
                width=round(depth, 2),
                height=height,
                rotation=0.0,
                isoClass=rs.iso_class,
                pressurePa=rs.pressure_pa,
                capacity=max(2, round(rs.area / 16.0)),
                function=f"{rs.name} operations",
                connectedRoomIds=[],
            )
            rooms.append(rm)
            placed = _place_equipment_for_room(rm, rs.required_equipment, eq_counter)
            equipment.extend(placed)
            eq_counter += len(placed)
            cur_x += rm_len
        return cur_x

    if topology == "dual_corridor":
        # North Material Corridor -> Middle Process Wing -> South Personnel Corridor
        middle_specs = support_specs + process_specs
        mid_depth = max(7.0, wing_depth_n)
        span_x = pack_row(middle_specs, corr_width, mid_depth)
        corr_len = max(20.0, round(span_x, 2))

        rooms.append(
            RoomSchema(
                id=f"rm-mcorr-{uuid.uuid4().hex[:4]}",
                name="Material Corridor",
                type="Clean Corridor",
                x=0.0,
                y=0.0,
                length=corr_len,
                width=corr_width,
                height=height,
                isoClass="ISO 8",
                pressurePa=15.0,
                capacity=6,
                function="Dedicated material transfer corridor",
            )
        )
        rooms.append(
            RoomSchema(
                id=f"rm-pcorr-{uuid.uuid4().hex[:4]}",
                name="Personnel Corridor",
                type="Clean Corridor",
                x=0.0,
                y=round(corr_width + mid_depth, 2),
                length=corr_len,
                width=corr_width,
                height=height,
                isoClass="ISO 7",
                pressurePa=25.0,
                capacity=8,
                function="Dedicated personnel access corridor",
            )
        )
        total_h = corr_width * 2 + mid_depth
    elif topology == "compact_grid":
        # Compact 3-tier layout: North bay + Central Corridor + South bay (narrower, deeper rooms)
        all_non_util = support_specs + process_specs
        third = max(1, (len(all_non_util) + 2) // 3)
        band_a = all_non_util[:third]
        band_b = all_non_util[third : third * 2]
        band_c = all_non_util[third * 2 :]
        d_a = 6.5
        d_b = 6.5
        d_c = 6.5
        s_a = pack_row(band_a, 0.0, d_a)
        corr_y = d_a
        s_b = pack_row(band_b, corr_y + corr_width, d_b)
        s_c = pack_row(band_c, corr_y + corr_width + d_b, d_c) if band_c else 0.0
        corr_len = max(16.0, round(max(s_a, s_b, s_c), 2))
        rooms.append(
            RoomSchema(
                id=f"rm-corr-{uuid.uuid4().hex[:4]}",
                name="Clean Corridor",
                type="Clean Corridor",
                x=0.0,
                y=round(corr_y, 2),
                length=corr_len,
                width=corr_width,
                height=height,
                isoClass="ISO 8",
                pressurePa=20.0,
                capacity=8,
                function="Compact central spine corridor",
            )
        )
        total_h = d_a + corr_width + d_b + (d_c if band_c else 0.0)
    elif topology == "u_shape":
        # U-shape: North bridge + West & East wings flanking a central Clean Corridor
        all_non_util = support_specs + process_specs
        split_idx = max(1, len(all_non_util) // 2)
        top_row = all_non_util[:split_idx]
        bot_row = all_non_util[split_idx:]
        span_top = pack_row(top_row, 0.0, wing_depth_n)
        span_bot = pack_row(bot_row, wing_depth_n + corr_width + 1.5, wing_depth_s)
        corr_len = max(20.0, round(max(span_top, span_bot), 2))
        rooms.append(
            RoomSchema(
                id=f"rm-corr-{uuid.uuid4().hex[:4]}",
                name="Clean Corridor",
                type="Clean Corridor",
                x=0.0,
                y=round(wing_depth_n, 2),
                length=corr_len,
                width=round(corr_width + 1.5, 2),
                height=height,
                isoClass="ISO 8",
                pressurePa=20.0,
                capacity=8,
                function="Central U-wing hall",
            )
        )
        total_h = wing_depth_n + corr_width + 1.5 + wing_depth_s
    else:
        span_n = pack_row(north_specs, 0.0, wing_depth_n)
        span_s = pack_row(south_specs, wing_depth_n + corr_width, wing_depth_s)
        corr_len = max(20.0, round(max(span_n, span_s), 2))
        rooms.append(
            RoomSchema(
                id=f"rm-corr-{uuid.uuid4().hex[:4]}",
                name="Clean Corridor",
                type="Clean Corridor",
                x=0.0,
                y=round(wing_depth_n, 2),
                length=corr_len,
                width=corr_width,
                height=height,
                isoClass="ISO 8",
                pressurePa=20.0,
                capacity=8,
                function="Main classified spine corridor",
            )
        )
        total_h = wing_depth_n + corr_width + wing_depth_s

    # East Utility bay
    for us in utility_specs:
        u_len = max(4.5, round(us.area / max(total_h, 8.0), 2))
        u_id = f"rm-util-{uuid.uuid4().hex[:4]}"
        u_room = RoomSchema(
            id=u_id,
            name=us.name,
            type="Utility Room",
            x=round(corr_len, 2),
            y=0.0,
            length=u_len,
            width=round(total_h, 2),
            height=max(height, 4.0),
            isoClass="CNC",
            pressurePa=0.0,
            capacity=2,
            function="AHU, WFI, and plant utilities",
        )
        rooms.append(u_room)
        placed = _place_equipment_for_room(u_room, us.required_equipment, eq_counter)
        equipment.extend(placed)
        eq_counter += len(placed)

    doors, connections, flow_routes = _rebuild_flows_and_doors(rooms, topology)

    topo_suffix = {
        "linear_spine": "Linear Spine",
        "central_core": "Central Clean Core",
        "dual_corridor": "Dual-Corridor Segregated",
        "compact_grid": "Compact Grid",
        "u_shape": "U-Wing Facility",
        "branching_tree": "Branching Multi-Product Tree",
    }[topology]
    name = (
        f"{spec.facility.name} — Alt {alt_label} ({topo_suffix})"
        if alt_label
        else f"{spec.facility.name} ({topo_suffix})"
    )

    return CanonicalLayoutSchema(
        id=layout_id,
        name=name,
        alternativeLabel=alt_label,
        alternativeGroup=group_id,
        isPreferred=(alt_label == "A"),
        rooms=rooms,
        equipment=equipment,
        doors=doors,
        connections=connections,
        flowRoutes=flow_routes,
        pressureRules=_default_rules(),
    )


_ROOM_ALIASES: dict[str, list[str]] = {
    "qc": ["quality control"],
    "qa": ["quality control"],
    "raw mat": ["raw material storage"],
    "raw material": ["raw material storage"],
    "warehouse": ["raw material storage"],
    "packing": ["packaging"],
    "pack": ["packaging"],
    "dispense": ["weighing and dispensing"],
    "weighing": ["weighing and dispensing"],
    "filling": ["aseptic filling"],
    "sterile": ["aseptic filling"],
    "gowning": ["change room"],
    "changing": ["change room"],
    "material airlock": ["mal"],
    "personnel airlock": ["pal"],
    "hvac": ["utility room"],
    "utilities": ["utility room"],
    "washing": ["equipment washing"],
    "corridor": ["clean corridor"],
}


def _normalize_label(text: str) -> str:
    return " ".join("".join(ch.lower() if ch.isalnum() or ch.isspace() else " " for ch in text).split())


def _match_room(layout: CanonicalLayoutSchema, query: str | None) -> RoomSchema | None:
    if not query or not layout.rooms:
        return None
    q = _normalize_label(query)
    if not q:
        return None

    expanded = [q]
    for alias, targets in _ROOM_ALIASES.items():
        if q == alias or alias in q:
            expanded.extend(targets)

    # 1. Exact name/type match
    exact = [
        r for r in layout.rooms if _normalize_label(r.name) in expanded or _normalize_label(r.type) in expanded
    ]
    if len(exact) == 1:
        return exact[0]
    if len(exact) > 1:
        # Prefer exact name match over type match before flagging ambiguity
        by_name = [r for r in exact if _normalize_label(r.name) == q]
        if len(by_name) == 1:
            return by_name[0]
        names = ", ".join(r.name for r in exact)
        raise ValueError(f"Ambiguous room reference '{query}'; matches multiple rooms: {names}.")

    # 2. Substring match
    sub = [
        r
        for r in layout.rooms
        if any(e in _normalize_label(r.name) or e in _normalize_label(r.type) for e in expanded)
    ]
    if len(sub) == 1:
        return sub[0]
    if len(sub) > 1:
        # Score by token overlap
        q_tokens = set(q.split())
        scored = sorted(
            sub,
            key=lambda r: len(q_tokens & set(_normalize_label(f"{r.name} {r.type}").split())),
            reverse=True,
        )
        top_score = len(q_tokens & set(_normalize_label(f"{scored[0].name} {scored[0].type}").split()))
        second_score = len(q_tokens & set(_normalize_label(f"{scored[1].name} {scored[1].type}").split()))
        if top_score > second_score:
            return scored[0]
        names = ", ".join(r.name for r in sub)
        raise ValueError(f"Ambiguous room reference '{query}'; matches multiple rooms: {names}.")

    # 3. Token overlap fallback (must share at least half of query tokens)
    q_tokens = set(q.split())
    best_tok: tuple[float, RoomSchema] | None = None
    ties = 0
    for r in layout.rooms:
        r_tokens = set(_normalize_label(f"{r.name} {r.type}").split())
        overlap = len(q_tokens & r_tokens) / max(1, len(q_tokens))
        if overlap >= 0.5:
            if best_tok is None or overlap > best_tok[0] + 1e-6:
                best_tok = (overlap, r)
                ties = 1
            elif abs(overlap - best_tok[0]) <= 1e-6:
                ties += 1
    if best_tok is not None and ties == 1:
        return best_tok[1]
    return None


def modify_resize_room(
    current: CanonicalLayoutSchema,
    target_query: str | None,
    target_area_m2: float | None,
    scale_factor: float | None,
    preserve_external_dimensions: bool,
) -> tuple[CanonicalLayoutSchema, str, list[str]]:
    layout = copy.deepcopy(current)
    target = _match_room(layout, target_query)
    if not target:
        raise ValueError(f"Could not find a room matching '{target_query}' in the current layout.")

    old_area = round(target.length * target.width, 1)
    desired_area = target_area_m2 if target_area_m2 else round(old_area * (scale_factor or 1.35), 1)
    new_len = round(max(2.5, desired_area / max(target.width, 1.0)), 2)
    delta_x = new_len - target.length
    notes: list[str] = []

    # Find rooms in the same horizontal band (overlapping y-range)
    same_band = [
        r
        for r in layout.rooms
        if r.id != target.id
        and r.type != "Clean Corridor"
        and r.type != "Utility Room"
        and abs(r.y - target.y) < 1.5
    ]

    if preserve_external_dimensions:
        # Redistribute length from other rooms in the same band so external bounding box does not grow
        shrinkable = [r for r in same_band if r.length > 3.2]
        available_slack = sum(r.length - 3.2 for r in shrinkable)
        if delta_x > available_slack + 0.1:
            notes.append(
                f"Requested +{delta_x:.1f}m width exceeds available slack ({available_slack:.1f}m) "
                "without changing external facility dimensions; redistributed maximum feasible space."
            )
            delta_x = available_slack
            new_len = round(target.length + delta_x, 2)

        if shrinkable and delta_x > 0:
            per_room_shrink = delta_x / len(shrinkable)
            for sr in shrinkable:
                sr.length = round(max(3.2, sr.length - per_room_shrink), 2)

        # Repack band left-to-right preserving order
        band_all = sorted([target, *same_band], key=lambda r: r.x)
        target.length = new_len
        cur_x = min(r.x for r in band_all)
        for r in band_all:
            dx = cur_x - r.x
            r.x = round(cur_x, 2)
            for eq in layout.equipment:
                if eq.roomId == r.id:
                    eq.x = round(min(max(r.x, eq.x + dx), max(r.x, r.x + r.length - eq.length)), 2)
            cur_x += r.length
    else:
        # Expand target and shift rooms to its right
        target.length = new_len
        for r in same_band:
            if r.x >= target.x + 0.1:
                r.x = round(r.x + delta_x, 2)
                for eq in layout.equipment:
                    if eq.roomId == r.id:
                        eq.x = round(eq.x + delta_x, 2)

        # Extend corridor & shift utility room if needed
        max_x = max(r.x + r.length for r in layout.rooms if r.type != "Utility Room")
        for r in layout.rooms:
            if r.type == "Clean Corridor":
                r.length = round(max(r.length, max_x - r.x), 2)
            elif r.type == "Utility Room":
                shift = max_x - r.x
                if shift > 0:
                    r.x = round(max_x, 2)
                    for eq in layout.equipment:
                        if eq.roomId == r.id:
                            eq.x = round(eq.x + shift, 2)

    # Re-center flows
    for fl in layout.flowRoutes:
        if fl.roomIds:
            rm_by_id = {r.id: r for r in layout.rooms}
            fl.points = [_center(rm_by_id[rid]) for rid in fl.roomIds if rid in rm_by_id]

    final_area = round(target.length * target.width, 1)
    summary = f'Resized "{target.name}" from {old_area} m² to {final_area} m² ({target.length}m × {target.width}m).'
    return layout, summary, notes


def modify_move_closer(
    current: CanonicalLayoutSchema,
    target_query: str | None,
    secondary_query: str | None,
) -> tuple[CanonicalLayoutSchema, str]:
    layout = copy.deepcopy(current)
    room_a = _match_room(layout, target_query)
    room_b = _match_room(layout, secondary_query)
    if not room_a or not room_b:
        raise ValueError("Could not identify both rooms to reposition.")

    # Swap positions of room_a and the neighbor closest to room_b (or swap wings)
    neighbors = [
        r
        for r in layout.rooms
        if r.id not in (room_a.id, room_b.id)
        and r.type not in ("Clean Corridor", "Utility Room")
    ]
    if not neighbors:
        return layout, f'"{room_a.name}" is already positioned near "{room_b.name}".'

    closest = min(neighbors, key=lambda r: math.hypot(r.x - room_b.x, r.y - room_b.y))
    ax, ay = room_a.x, room_a.y
    room_a.x, room_a.y = closest.x, closest.y
    closest.x, closest.y = ax, ay

    for eq in layout.equipment:
        if eq.roomId == room_a.id:
            eq.x = round(room_a.x + max(0.2, (room_a.length - eq.length) / 2.0), 2)
            eq.y = round(room_a.y + max(0.2, (room_a.width - eq.width) / 2.0), 2)
        elif eq.roomId == closest.id:
            eq.x = round(closest.x + max(0.2, (closest.length - eq.length) / 2.0), 2)
            eq.y = round(closest.y + max(0.2, (closest.width - eq.width) / 2.0), 2)

    return layout, f'Repositioned "{room_a.name}" closer to "{room_b.name}" while preserving room dimensions.'


def modify_add_airlock(
    current: CanonicalLayoutSchema,
    room_a_query: str | None,
    room_b_query: str | None,
    airlock_type: Literal["MAL", "PAL"],
) -> tuple[CanonicalLayoutSchema, str]:
    layout = copy.deepcopy(current)
    if len(layout.rooms) < 2:
        raise ValueError("At least two rooms are required in the current layout to insert an airlock.")

    room_a = _match_room(layout, room_a_query)
    room_b = _match_room(layout, room_b_query)

    if room_a_query and not room_a:
        raise ValueError(f"Could not find a room matching '{room_a_query}' in the current layout.")
    if room_b_query and not room_b:
        raise ValueError(f"Could not find a room matching '{room_b_query}' in the current layout.")

    if not room_a:
        room_a = next((r for r in layout.rooms if r.type == "Raw Material Storage"), layout.rooms[0])
    if not room_b:
        room_b = next((r for r in layout.rooms if r.id != room_a.id and r.type != "Clean Corridor"), layout.rooms[1])

    airlock_len = 4.0
    airlock_w = room_a.width
    insert_x = round(room_a.x + room_a.length, 2)
    insert_y = room_a.y

    # Shift rooms in the same horizontal band to the right of room_a to make space
    for r in layout.rooms:
        if r.id != room_a.id and r.type not in ("Clean Corridor",) and abs(r.y - insert_y) < 1.5 and r.x >= insert_x - 0.1:
            r.x = round(r.x + airlock_len, 2)
            for eq in layout.equipment:
                if eq.roomId == r.id:
                    eq.x = round(eq.x + airlock_len, 2)

    # Extend corridor & shift utility if needed
    max_x = max(r.x + r.length for r in layout.rooms if r.type != "Utility Room")
    for r in layout.rooms:
        if r.type == "Clean Corridor":
            r.length = round(max(r.length, max_x - r.x), 2)

    airlock_id = f"rm-{airlock_type.lower()}-{uuid.uuid4().hex[:4]}"
    airlock_count = sum(1 for r in layout.rooms if r.type == airlock_type) + 1
    airlock = RoomSchema(
        id=airlock_id,
        name=f"{airlock_type}-0{airlock_count}",
        type=airlock_type,
        x=insert_x,
        y=insert_y,
        length=airlock_len,
        width=airlock_w,
        height=room_a.height,
        isoClass="ISO 8" if airlock_type == "MAL" else "ISO 7",
        pressurePa=15.0 if airlock_type == "MAL" else 25.0,
        capacity=2,
        function=f"{'Material' if airlock_type == 'MAL' else 'Personnel'} Airlock between {room_a.name} and {room_b.name}",
        connectedRoomIds=[room_a.id, room_b.id],
    )
    layout.rooms.append(airlock)

    layout.doors.extend(
        [
            DoorSchema(
                id=f"dr-al1-{uuid.uuid4().hex[:4]}",
                roomId=room_a.id,
                connectedRoomId=airlock_id,
                wall="east",
                position=0.5,
                width=1.4,
                swingDirection="inward_right",
                doorType="interlock",
            ),
            DoorSchema(
                id=f"dr-al2-{uuid.uuid4().hex[:4]}",
                roomId=airlock_id,
                connectedRoomId=room_b.id,
                wall="east",
                position=0.5,
                width=1.4,
                swingDirection="outward_left",
                doorType="interlock",
            ),
        ]
    )
    layout.connections.extend(
        [
            ConnectionSchema(id=f"cn-al1-{uuid.uuid4().hex[:4]}", fromRoomId=room_a.id, toRoomId=airlock_id, connectionType="airlock"),
            ConnectionSchema(id=f"cn-al2-{uuid.uuid4().hex[:4]}", fromRoomId=airlock_id, toRoomId=room_b.id, connectionType="airlock"),
        ]
    )

    return layout, f'Added {airlock.name} ({airlock_len}m × {airlock_w}m) with interlocked doors between "{room_a.name}" and "{room_b.name}".'


def optimize_material_travel(current: CanonicalLayoutSchema) -> tuple[CanonicalLayoutSchema, float, float]:
    best = copy.deepcopy(current)
    before_dist = compute_flow_distance(best, "material")

    mat_flow = next((f for f in best.flowRoutes if f.type == "material"), None)
    if not mat_flow or len(mat_flow.roomIds) < 3:
        return best, before_dist, before_dist

    swappable = [
        r
        for r in best.rooms
        if r.type not in ("Clean Corridor", "Utility Room", "PAL", "Change Room")
    ]
    if len(swappable) < 2:
        return best, before_dist, before_dist

    best_dist = before_dist
    # Pairwise slot swap search to minimize actual material travel distance
    for i in range(len(swappable)):
        for j in range(i + 1, len(swappable)):
            cand = copy.deepcopy(best)
            ra = next(r for r in cand.rooms if r.id == swappable[i].id)
            rb = next(r for r in cand.rooms if r.id == swappable[j].id)

            # Swap positions and re-pack their respective bands cleanly
            ra_x, ra_y = ra.x, ra.y
            ra.x, ra.y = rb.x, rb.y
            rb.x, rb.y = ra_x, ra_y

            # Recompute flow points from updated room centers
            rm_map = {r.id: r for r in cand.rooms}
            for fl in cand.flowRoutes:
                if fl.roomIds:
                    fl.points = [_center(rm_map[rid]) for rid in fl.roomIds if rid in rm_map]

            cand_dist = compute_flow_distance(cand, "material")
            if cand_dist < best_dist - 0.1:
                # Re-center equipment inside swapped rooms
                for eq in cand.equipment:
                    rm = rm_map.get(eq.roomId)
                    if rm:
                        eq.x = round(rm.x + max(0.2, (rm.length - eq.length) / 2.0), 2)
                        eq.y = round(rm.y + max(0.2, (rm.width - eq.width) / 2.0), 2)
                best = cand
                best_dist = cand_dist

    return best, before_dist, best_dist


def fit_layout_into_envelope(
    rooms: list[RoomSchema],
    equipment: list[EquipmentSchema],
    env_length: float | None,
    env_width: float | None,
) -> tuple[bool, float, float]:
    """
    Normalizes layout origin to (0, 0) and, when a target rectangular envelope
    (env_length x env_width) is specified, proportionally scales room and equipment
    geometry to fit 100% strictly inside 0 <= x, x+L <= env_length, 0 <= y, y+W <= env_width.
    Returns (was_scaled, scale_x, scale_y).
    """
    if not rooms:
        return False, 1.0, 1.0

    min_x = min(r.x for r in rooms)
    min_y = min(r.y for r in rooms)
    if abs(min_x) > 1e-4 or abs(min_y) > 1e-4:
        for r in rooms:
            r.x = round(r.x - min_x, 2)
            r.y = round(r.y - min_y, 2)
        for eq in equipment:
            eq.x = round(eq.x - min_x, 2)
            eq.y = round(eq.y - min_y, 2)

    if not env_length or not env_width:
        return False, 1.0, 1.0

    max_x = max(r.x + r.length for r in rooms)
    max_y = max(r.y + r.width for r in rooms)
    sx = env_length / max_x if max_x > env_length else 1.0
    sy = env_width / max_y if max_y > env_width else 1.0
    if sx >= 0.999 and sy >= 0.999:
        return False, 1.0, 1.0

    for r in rooms:
        r.x = round(r.x * sx, 2)
        r.y = round(r.y * sy, 2)
        r.length = round(max(0.5, r.length * sx), 2)
        r.width = round(max(0.5, r.width * sy), 2)
        # Clamp strictly to envelope boundary
        if r.x + r.length > env_length:
            r.length = round(max(0.5, env_length - r.x), 2)
        if r.y + r.width > env_width:
            r.width = round(max(0.5, env_width - r.y), 2)

    rm_map = {r.id: r for r in rooms}
    for eq in equipment:
        rm = rm_map.get(eq.roomId)
        eq.x = round(eq.x * sx, 2)
        eq.y = round(eq.y * sy, 2)
        eq.length = round(max(0.4, eq.length * sx), 2)
        eq.width = round(max(0.4, eq.width * sy), 2)
        if rm:
            eq.length = min(eq.length, max(0.4, round(rm.length - 0.2, 2)))
            eq.width = min(eq.width, max(0.4, round(rm.width - 0.2, 2)))
            eq.x = round(min(max(rm.x + 0.1, eq.x), max(rm.x, rm.x + rm.length - eq.length - 0.1)), 2)
            eq.y = round(min(max(rm.y + 0.1, eq.y), max(rm.y, rm.y + rm.width - eq.width - 0.1)), 2)

    return True, round(sx, 3), round(sy, 3)


def _shared_wall_door_info(
    a: RoomSchema, b: RoomSchema, tol: float = 0.65
) -> tuple[Literal["north", "south", "east", "west"], float, Point2D] | None:
    """
    If rooms `a` and `b` share a wall segment (with overlap >= 0.6 m), return
    (wall_on_a, position_0_to_1_on_a, world_midpoint_point).
    """
    # Check east/west shared vertical wall
    ov_y_lo = max(a.y, b.y)
    ov_y_hi = min(a.y + a.width, b.y + b.width)
    if ov_y_hi - ov_y_lo >= 0.6:
        mid_y = round((ov_y_lo + ov_y_hi) / 2.0, 2)
        if abs((a.x + a.length) - b.x) <= tol:
            pos = max(0.15, min(0.85, (mid_y - a.y) / max(0.1, a.width)))
            return "east", round(pos, 3), Point2D(x=round(a.x + a.length, 2), y=mid_y)
        if abs((b.x + b.length) - a.x) <= tol:
            pos = max(0.15, min(0.85, (mid_y - a.y) / max(0.1, a.width)))
            return "west", round(pos, 3), Point2D(x=round(a.x, 2), y=mid_y)

    # Check north/south shared horizontal wall
    ov_x_lo = max(a.x, b.x)
    ov_x_hi = min(a.x + a.length, b.x + b.length)
    if ov_x_hi - ov_x_lo >= 0.6:
        mid_x = round((ov_x_lo + ov_x_hi) / 2.0, 2)
        if abs((a.y + a.width) - b.y) <= tol:
            pos = max(0.15, min(0.85, (mid_x - a.x) / max(0.1, a.length)))
            return "south", round(pos, 3), Point2D(x=mid_x, y=round(a.y + a.width, 2))
        if abs((b.y + b.width) - a.y) <= tol:
            pos = max(0.15, min(0.85, (mid_x - a.x) / max(0.1, a.length)))
            return "north", round(pos, 3), Point2D(x=mid_x, y=round(a.y, 2))

    return None


def ensure_full_room_connectivity(
    rooms: list[RoomSchema],
    doors: list[DoorSchema],
    connections: list[ConnectionSchema],
) -> None:
    """
    Enforces the Graph Connectivity Invariant:
    Runs BFS reachability from the main Clean Corridor / Divergence Hub.
    For every doorless or unreachable room, inserts a valid door & connection
    along a shared wall with an adjacent reachable room (or nearest touching room).
    """
    if len(rooms) < 2:
        return

    rm_map = {r.id: r for r in rooms}
    adj_edges: dict[str, set[str]] = {r.id: set() for r in rooms}
    for c in connections:
        if c.fromRoomId in adj_edges and c.toRoomId in adj_edges:
            adj_edges[c.fromRoomId].add(c.toRoomId)
            adj_edges[c.toRoomId].add(c.fromRoomId)
    for d in doors:
        if d.roomId in adj_edges and d.connectedRoomId and d.connectedRoomId in adj_edges:
            adj_edges[d.roomId].add(d.connectedRoomId)
            adj_edges[d.connectedRoomId].add(d.roomId)

    def bfs_reachable(root_id: str) -> set[str]:
        seen = {root_id}
        queue = [root_id]
        while queue:
            cur = queue.pop(0)
            for nb in adj_edges.get(cur, ()):
                if nb not in seen:
                    seen.add(nb)
                    queue.append(nb)
        return seen

    root = next(
        (r for r in rooms if r.type == "Clean Corridor"),
        next((r for r in rooms if r.type == "Divergence Distribution Hub"), rooms[0]),
    )

    def link_pair(ra: RoomSchema, rb: RoomSchema, wall_info: tuple[Literal["north", "south", "east", "west"], float, Point2D]) -> None:
        wall, pos, _ = wall_info
        c_type: Literal["door", "airlock", "corridor"] = (
            "airlock"
            if (ra.type in ("MAL", "PAL") or rb.type in ("MAL", "PAL"))
            else "corridor"
            if (ra.type == "Clean Corridor" or rb.type == "Clean Corridor")
            else "door"
        )
        doors.append(
            DoorSchema(
                id=f"dr-auto-{uuid.uuid4().hex[:5]}",
                roomId=ra.id,
                connectedRoomId=rb.id,
                wall=wall,
                position=pos,
                width=1.2,
                doorType="interlock" if c_type == "airlock" else "standard",
            )
        )
        connections.append(
            ConnectionSchema(
                id=f"cn-auto-{uuid.uuid4().hex[:5]}",
                fromRoomId=ra.id,
                toRoomId=rb.id,
                connectionType=c_type,
            )
        )
        adj_edges[ra.id].add(rb.id)
        adj_edges[rb.id].add(ra.id)

    # Iteratively attach unreachable rooms that touch a reachable room
    for _ in range(len(rooms) + 2):
        reachable = bfs_reachable(root.id)
        unreachable = [r for r in rooms if r.id not in reachable]
        if not unreachable:
            break
        added = False
        for ur in unreachable:
            best_wall = None
            best_nb = None
            # Prefer connecting to a Clean Corridor or Divergence Hub
            candidates = sorted(
                (rm_map[rid] for rid in reachable),
                key=lambda r: (0 if r.type in ("Clean Corridor", "Divergence Distribution Hub") else 1),
            )
            for rr in candidates:
                winfo = _shared_wall_door_info(ur, rr)
                if winfo is not None:
                    best_wall = winfo
                    best_nb = rr
                    break
            if best_wall is not None and best_nb is not None:
                link_pair(ur, best_nb, best_wall)
                added = True
                break
        if not added:
            # Relax gap tolerance once to bridge small layout buffer gaps to nearest corridor/room
            for ur in unreachable:
                candidates = sorted(
                    (rm_map[rid] for rid in reachable),
                    key=lambda r: math.hypot(_center(ur).x - _center(r).x, _center(ur).y - _center(r).y),
                )
                for rr in candidates:
                    winfo = _shared_wall_door_info(ur, rr, tol=1.6)
                    if winfo is not None:
                        link_pair(ur, rr, winfo)
                        added = True
                        break
                if added:
                    break
        if not added:
            break

    # Ensure even doorless rooms connected only logically get a shared-wall door if possible
    for r in rooms:
        if not adj_edges.get(r.id):
            for other in rooms:
                if other.id == r.id:
                    continue
                winfo = _shared_wall_door_info(r, other, tol=1.6)
                if winfo is not None:
                    link_pair(r, other, winfo)
                    break

    # Sync connectedRoomIds symmetrically
    for r in rooms:
        r.connectedRoomIds = sorted(adj_edges.get(r.id, set()))


def _door_midpoint(door: DoorSchema, rm_map: dict[str, RoomSchema]) -> Point2D | None:
    rm = rm_map.get(door.roomId)
    if not rm:
        return None
    if door.wall == "east":
        return Point2D(x=round(rm.x + rm.length, 2), y=round(rm.y + rm.width * door.position, 2))
    if door.wall == "west":
        return Point2D(x=round(rm.x, 2), y=round(rm.y + rm.width * door.position, 2))
    if door.wall == "north":
        return Point2D(x=round(rm.x + rm.length * door.position, 2), y=round(rm.y, 2))
    return Point2D(x=round(rm.x + rm.length * door.position, 2), y=round(rm.y + rm.width, 2))


def _manhattan_step(p1: Point2D, p2: Point2D, horizontal_first: bool = True) -> list[Point2D]:
    """Returns orthogonal (right-angle) segments connecting p1 to p2."""
    if abs(p1.x - p2.x) < 0.05 or abs(p1.y - p2.y) < 0.05:
        return [p2]
    elbow = Point2D(x=p2.x, y=p1.y) if horizontal_first else Point2D(x=p1.x, y=p2.y)
    return [elbow, p2]


def route_orthogonal_flow_points(
    rooms: list[RoomSchema],
    doors: list[DoorSchema],
    connections: list[ConnectionSchema],
    flow_routes: list[FlowRouteSchema],
) -> None:
    """
    Replaces diagonal center-to-center flow lines with orthogonal (Manhattan)
    door-to-door waypoints computed via BFS shortest path over the real room+door graph.
    """
    if not rooms or not flow_routes:
        return

    rm_map = {r.id: r for r in rooms}
    adj: dict[str, list[tuple[str, Point2D | None]]] = {r.id: [] for r in rooms}
    door_by_pair: dict[tuple[str, str], DoorSchema] = {}

    for d in doors:
        if d.roomId in rm_map and d.connectedRoomId and d.connectedRoomId in rm_map:
            key = (min(d.roomId, d.connectedRoomId), max(d.roomId, d.connectedRoomId))
            door_by_pair[key] = d

    for c in connections:
        if c.fromRoomId not in rm_map or c.toRoomId not in rm_map:
            continue
        key = (min(c.fromRoomId, c.toRoomId), max(c.fromRoomId, c.toRoomId))
        dr = door_by_pair.get(key)
        dpt = _door_midpoint(dr, rm_map) if dr else None
        if dpt is None:
            winfo = _shared_wall_door_info(rm_map[c.fromRoomId], rm_map[c.toRoomId], tol=2.0)
            dpt = winfo[2] if winfo else None
        adj[c.fromRoomId].append((c.toRoomId, dpt))
        adj[c.toRoomId].append((c.fromRoomId, dpt))

    def bfs_path(src: str, dst: str) -> list[tuple[str, Point2D | None]] | None:
        if src == dst:
            return [(src, None)]
        visited = {src}
        queue: list[list[tuple[str, Point2D | None]]] = [[(src, None)]]
        while queue:
            path = queue.pop(0)
            cur = path[-1][0]
            for nb, dpt in adj.get(cur, []):
                if nb in visited:
                    continue
                nxt_path = [*path, (nb, dpt)]
                if nb == dst:
                    return nxt_path
                visited.add(nb)
                queue.append(nxt_path)
        return None

    for flow in flow_routes:
        if len(flow.roomIds) < 2:
            continue
        pts: list[Point2D] = []
        valid_ids = [rid for rid in flow.roomIds if rid in rm_map]
        if len(valid_ids) < 2:
            continue

        def append_pt(p: Point2D) -> None:
            if not pts or math.hypot(pts[-1].x - p.x, pts[-1].y - p.y) > 0.08:
                pts.append(p)

        start_c = _center(rm_map[valid_ids[0]])
        append_pt(start_c)

        for i in range(len(valid_ids) - 1):
            src, dst = valid_ids[i], valid_ids[i + 1]
            chain = bfs_path(src, dst)
            if not chain:
                # Fallback to orthogonal L-step (never raw diagonal)
                for p in _manhattan_step(pts[-1], _center(rm_map[dst])):
                    append_pt(p)
                continue
            for j in range(1, len(chain)):
                rm_id, dpt = chain[j]
                rm_c = _center(rm_map[rm_id])
                if dpt is not None:
                    for p in _manhattan_step(pts[-1], dpt, horizontal_first=True):
                        append_pt(p)
                    for p in _manhattan_step(pts[-1], rm_c, horizontal_first=False):
                        append_pt(p)
                else:
                    for p in _manhattan_step(pts[-1], rm_c, horizontal_first=True):
                        append_pt(p)

        flow.points = pts


def build_branching_tree_layout(
    spec: ParsedFacilitySpec,
    seed: int,
    group_id: str | None = None,
    alt_label: str | None = None,
) -> CanonicalLayoutSchema:
    """
    Zero-void flush 2D rectangular branching multi-product cleanroom layout:
      - Left processing zone (0 .. wing_w): rows stretch flush wall-to-wall to wing_w
        (North shared_upstream -> Divergence Distribution Hub -> Parallel downstream branches)
      - Central vertical Clean Corridor spine (wing_w .. wing_w + corr_w, full height 0 .. env_w):
        physically touches every left bay and every right support room
      - Right perimeter support wing (wing_w + corr_w .. env_l, full height 0 .. env_w):
        QC Lab, Utility Room, Change Room stacked flush with zero voids
    """
    import random

    from ..schemas import BranchFlowStyle, ProcessGraph

    rng = random.Random(seed)
    layout_id = f"layout-{uuid.uuid4().hex[:8]}"
    height = spec.facility.height or 3.8

    upstream_specs = [r for r in spec.rooms if r.line_role == "shared_upstream"]
    hub_specs = [r for r in spec.rooms if r.line_role == "divergence_hub" or r.is_divergence_point]
    utility_specs = [r for r in spec.rooms if r.type == "Utility Room"]
    qc_specs = [r for r in spec.rooms if r.type == "Quality Control"]
    change_specs = [r for r in spec.rooms if r.type == "Change Room"]

    branch_buckets: dict[str, list[RoomSpec]] = {"branch_a": [], "branch_b": [], "branch_c": []}
    for r in spec.rooms:
        if r in upstream_specs or r in hub_specs or r in utility_specs or r in qc_specs or r in change_specs:
            continue
        if r.line_role in ("branch_a", "branch_b", "branch_c"):
            branch_buckets[r.line_role].append(r)
        elif r.served_products and spec.products:
            p_names = [p.name for p in spec.products]
            try:
                p_idx = p_names.index(r.served_products[0])
                key = ("branch_a", "branch_b", "branch_c")[p_idx % 3]
            except ValueError:
                key = "branch_a"
            branch_buckets[key].append(r)
        else:
            branch_buckets["branch_a"].append(r)

    active_branches = [(k, v) for k, v in branch_buckets.items() if v]
    if not active_branches:
        active_branches = [("branch_a", [])]

    # Target compact rectangular envelope (no 1D snakes)
    raw_total_area = max(240.0, sum(r.area for r in spec.rooms))
    target_aspect = rng.uniform(1.42, 1.65)
    env_l = spec.facility.length or round(math.sqrt(raw_total_area * 1.18 * target_aspect), 1)
    env_w = spec.facility.width or round(math.sqrt(raw_total_area * 1.18 / target_aspect), 1)

    support_east = qc_specs + change_specs + utility_specs
    has_east = len(support_east) > 0

    corr_w = round(max(2.6, min(3.6, env_l * 0.085)), 2)
    east_w = round(max(5.5, min(env_l * 0.24, 11.0)), 2) if has_east else 0.0
    wing_w = round(max(12.0, env_l - corr_w - east_w), 2)
    if wing_w + corr_w + east_w > env_l + 0.01:
        env_l = round(wing_w + corr_w + east_w, 2)

    # Build ordered list of flush horizontal rows for the left processing zone
    left_rows: list[tuple[str, list[RoomSpec]]] = []
    if upstream_specs:
        # Split upstream into at most 2 rows if wide
        if len(upstream_specs) > 3:
            mid = (len(upstream_specs) + 1) // 2
            left_rows.append(("upstream", upstream_specs[:mid]))
            left_rows.append(("upstream", upstream_specs[mid:]))
        else:
            left_rows.append(("upstream", upstream_specs))
    if hub_specs:
        left_rows.append(("hub", hub_specs))
    for b_idx, (b_key, b_specs) in enumerate(active_branches):
        if b_specs:
            # Insert a real flush thermal buffer corridor between adjacent heating & cooling branches
            if b_idx > 0 and left_rows:
                prev_tags = " ".join((r.type or "").lower() for r in left_rows[-1][1])
                curr_tags = " ".join((r.type or "").lower() for r in b_specs)
                if ("heating" in prev_tags and "cooling" in curr_tags) or (
                    "cooling" in prev_tags and "heating" in curr_tags
                ):
                    left_rows.append(
                        (
                            "buffer",
                            [
                                RoomSpec(
                                    name="Thermal Buffer Corridor",
                                    type="Clean Corridor",
                                    iso_class="ISO 8",
                                    area=24.0,
                                    pressure_pa=20.0,
                                    required_equipment=[],
                                    thermal_or_chemical_tag="Thermal Buffer",
                                )
                            ],
                        )
                    )
            left_rows.append((b_key, b_specs))

    if not left_rows:
        left_rows.append(("branch_a", []))

    n_rows = len(left_rows)
    # Allocate full height env_w across left_rows proportionally (zero vertical gaps!)
    row_weights = [
        max(1.0, sum(r.area for r in rlist) ** 0.55) if rlist else 1.0
        for _, rlist in left_rows
    ]
    total_weight = sum(row_weights)
    row_heights: list[float] = []
    acc_h = 0.0
    for i, w in enumerate(row_weights):
        if i == n_rows - 1:
            row_heights.append(round(max(2.8, env_w - acc_h), 2))
        else:
            h_i = round(max(2.8, (w / total_weight) * env_w), 2)
            row_heights.append(h_i)
            acc_h += h_i
    total_h = round(sum(row_heights), 2)

    rooms: list[RoomSchema] = []
    equipment: list[EquipmentSchema] = []
    doors: list[DoorSchema] = []
    connections: list[ConnectionSchema] = []
    flow_routes: list[FlowRouteSchema] = []
    eq_counter = 0

    def make_room(rs: RoomSpec, x: float, y: float, length: float, width: float) -> RoomSchema:
        nonlocal eq_counter
        rm = RoomSchema(
            id=f"rm-{uuid.uuid4().hex[:6]}",
            name=rs.name,
            type=rs.type,
            x=round(x, 2),
            y=round(y, 2),
            length=round(max(2.0, length), 2),
            width=round(max(2.0, width), 2),
            height=height,
            rotation=0.0,
            isoClass=rs.iso_class,
            pressurePa=rs.pressure_pa,
            capacity=max(2, round(rs.area / 16.0)),
            function=f"{rs.name} operations",
            lineRole=rs.line_role,
            servedProducts=list(rs.served_products),
            thermalOrChemicalTag=rs.thermal_or_chemical_tag,
            isDivergencePoint=rs.is_divergence_point,
        )
        rooms.append(rm)
        placed = _place_equipment_for_room(rm, rs.required_equipment, eq_counter)
        equipment.extend(placed)
        eq_counter += len(placed)
        return rm

    # 1. Central Vertical Clean Corridor Spine (full height, touches every row & support room!)
    corr_room = RoomSchema(
        id=f"rm-corr-{uuid.uuid4().hex[:4]}",
        name="Clean Corridor",
        type="Clean Corridor",
        x=wing_w,
        y=0.0,
        length=corr_w,
        width=total_h,
        height=height,
        isoClass="ISO 8",
        pressurePa=20.0,
        capacity=8,
        function="Central vertical circulation spine connecting all processing wings and support rooms",
    )
    rooms.append(corr_room)

    # 2. Pack each left row flush from x=0 EXACTLY to x=wing_w (zero voids!)
    trunk_rooms: list[RoomSchema] = []
    hub_room: RoomSchema | None = None
    branch_room_lists: dict[str, list[RoomSchema]] = {}
    cur_y = 0.0

    for row_idx, (row_tag, r_specs) in enumerate(left_rows):
        rh = row_heights[row_idx]
        if not r_specs:
            cur_y = round(cur_y + rh, 2)
            continue
        area_sum = max(1.0, sum(max(12.0, rs.area) for rs in r_specs))
        cx = 0.0
        row_placed: list[RoomSchema] = []
        for c_idx, rs in enumerate(r_specs):
            if c_idx == len(r_specs) - 1:
                rl = round(max(2.0, wing_w - cx), 2)
            else:
                rl = round(max(2.0, (max(12.0, rs.area) / area_sum) * wing_w), 2)
            rm = make_room(rs, cx, cur_y, rl, rh)
            row_placed.append(rm)
            cx = round(cx + rl, 2)

        # Link horizontal neighbors inside the row
        for i in range(len(row_placed) - 1):
            a, b = row_placed[i], row_placed[i + 1]
            c_type: Literal["door", "airlock", "corridor"] = (
                "airlock" if (a.type == "MAL" or b.type == "MAL") else "door"
            )
            doors.append(
                DoorSchema(
                    id=f"dr-r{row_idx}-{i}",
                    roomId=a.id,
                    connectedRoomId=b.id,
                    wall="east",
                    position=0.5,
                    width=1.3,
                    doorType="interlock" if c_type == "airlock" else "standard",
                )
            )
            connections.append(
                ConnectionSchema(
                    id=f"cn-r{row_idx}-{i}",
                    fromRoomId=a.id,
                    toRoomId=b.id,
                    connectionType=c_type,
                )
            )

        # Connect rightmost room of row flush into the vertical Clean Corridor spine
        rightmost = row_placed[-1]
        doors.append(
            DoorSchema(
                id=f"dr-corr-l-{row_idx}",
                roomId=rightmost.id,
                connectedRoomId=corr_room.id,
                wall="east",
                position=0.5,
                width=1.4,
                doorType="standard",
            )
        )
        connections.append(
            ConnectionSchema(
                id=f"cn-corr-l-{row_idx}",
                fromRoomId=rightmost.id,
                toRoomId=corr_room.id,
                connectionType="corridor",
            )
        )

        if row_tag == "upstream":
            trunk_rooms.extend(row_placed)
        elif row_tag == "hub":
            hub_room = row_placed[0]
        elif row_tag == "buffer":
            pass
        else:
            branch_room_lists.setdefault(row_tag, []).extend(row_placed)

        cur_y = round(cur_y + rh, 2)

    # Link trunk -> hub (via shared wall or corridor) and build shared upstream flow route
    if trunk_rooms and hub_room:
        doors.append(
            DoorSchema(
                id="dr-hub-in",
                roomId=trunk_rooms[-1].id,
                connectedRoomId=hub_room.id,
                wall="south",
                position=0.5,
                width=1.5,
                doorType="interlock",
            )
        )
        connections.append(
            ConnectionSchema(
                id="cn-hub-in",
                fromRoomId=trunk_rooms[-1].id,
                toRoomId=hub_room.id,
                connectionType="corridor",
            )
        )

    if trunk_rooms:
        up_ids = [r.id for r in trunk_rooms] + ([hub_room.id] if hub_room else [])
        flow_routes.append(
            FlowRouteSchema(
                id=f"fl-shared-{uuid.uuid4().hex[:4]}",
                name="Shared Upstream Flow",
                type="material",
                points=[],
                roomIds=up_ids,
                branchStyle="shared_upstream",
                productNames=[p.name for p in spec.products] if spec.products else [],
            )
        )

    for b_key, wing_rooms in branch_room_lists.items():
        if not wing_rooms:
            continue
        tags = " ".join((r.thermalOrChemicalTag or "").lower() for r in wing_rooms)
        b_style: BranchFlowStyle = "packaging_split"
        if "extra api" in tags:
            b_style = "extra_chemical"
        elif "heating" in tags:
            b_style = "heating"
        elif "cooling" in tags:
            b_style = "cooling"
        f_ids = ([hub_room.id] if hub_room else []) + [r.id for r in wing_rooms]
        p_names = wing_rooms[-1].servedProducts or [b_key]
        flow_routes.append(
            FlowRouteSchema(
                id=f"fl-{b_key}-{uuid.uuid4().hex[:4]}",
                name=f"{', '.join(p_names)} Branch ({b_style.replace('_', ' ').title()})",
                type="material",
                points=[],
                roomIds=f_ids,
                branchStyle=b_style,
                productNames=p_names,
            )
        )

    # 3. Right Perimeter Support Wing flush against Clean Corridor (zero voids!)
    if support_east:
        east_x = round(wing_w + corr_w, 2)
        seg_weights = [max(1.0, rs.area) for rs in support_east]
        seg_sum = sum(seg_weights)
        cy = 0.0
        for s_idx, rs in enumerate(support_east):
            if s_idx == len(support_east) - 1:
                h_this = round(max(2.5, total_h - cy), 2)
            else:
                h_this = round(max(2.5, (seg_weights[s_idx] / seg_sum) * total_h), 2)
            s_room = make_room(rs, east_x, cy, east_w, h_this)
            doors.append(
                DoorSchema(
                    id=f"dr-corr-r-{s_idx}",
                    roomId=s_room.id,
                    connectedRoomId=corr_room.id,
                    wall="west",
                    position=0.5,
                    width=1.2,
                    doorType="standard",
                )
            )
            connections.append(
                ConnectionSchema(
                    id=f"cn-corr-r-{s_idx}",
                    fromRoomId=s_room.id,
                    toRoomId=corr_room.id,
                    connectionType="corridor",
                )
            )
            cy = round(cy + h_this, 2)

    # Enforce positive pressure cascade on connected edges
    iso_rank = {"ISO 5": 5, "ISO 6": 6, "ISO 7": 7, "ISO 8": 8, "CNC": 9}
    rm_map = {r.id: r for r in rooms}
    for _ in range(3):
        for c in connections:
            ra = rm_map.get(c.fromRoomId)
            rb = rm_map.get(c.toRoomId)
            if not ra or not rb:
                continue
            rank_a = iso_rank.get(ra.isoClass, 9)
            rank_b = iso_rank.get(rb.isoClass, 9)
            if rank_a < rank_b and ra.pressurePa <= rb.pressurePa:
                ra.pressurePa = round(rb.pressurePa + 10.0, 1)
            elif rank_b < rank_a and rb.pressurePa <= ra.pressurePa:
                rb.pressurePa = round(ra.pressurePa + 10.0, 1)

    # Guarantee zero landlocked/doorless rooms & orthogonal door-to-door flow routing
    ensure_full_room_connectivity(rooms, doors, connections)
    route_orthogonal_flow_points(rooms, doors, connections, flow_routes)

    parsed_pg: ProcessGraph | None = None
    if spec.process_graph and spec.process_graph.get("nodes"):
        try:
            parsed_pg = ProcessGraph.model_validate(spec.process_graph)
        except Exception:
            parsed_pg = None

    name = (
        f"{spec.facility.name} — Alt {alt_label} (2D Flush Branching Cleanroom)"
        if alt_label
        else f"{spec.facility.name} (2D Flush Branching Cleanroom)"
    )

    return CanonicalLayoutSchema(
        id=layout_id,
        name=name,
        alternativeLabel=alt_label,
        alternativeGroup=group_id,
        isPreferred=(alt_label == "A"),
        rooms=rooms,
        equipment=equipment,
        doors=doors,
        connections=connections,
        flowRoutes=flow_routes,
        pressureRules=_default_rules(),
        products=list(spec.products),
        processGraph=parsed_pg,
        divergenceSummary=spec.divergence_summary or None,
    )
