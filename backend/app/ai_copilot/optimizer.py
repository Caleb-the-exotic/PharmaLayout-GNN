from __future__ import annotations

import math
import random
import secrets
import uuid
from typing import Literal, Sequence

from ..schemas import (
    CanonicalLayoutSchema,
    EquipmentSchema,
    PressureRuleSchema,
    RoomSchema,
)
from .schemas import (
    AlternativeCandidate,
    GenerationConfig,
    GenerationMetrics,
    ObjectiveScores,
    ParsedFacilitySpec,
    RoomSpec,
    ValidationReport,
)
from .spatial_engine import (
    EQUIPMENT_SPECS,
    TopologyMode,
    _center,
    _rebuild_flows_and_doors,
)
from .validator import evaluate_layout_engineering

ALL_TOPOLOGIES: list[TopologyMode] = [
    "linear_spine",
    "central_core",
    "dual_corridor",
    "compact_grid",
    "u_shape",
    "branching_tree",
]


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


def compute_objective_scores(metrics: GenerationMetrics) -> ObjectiveScores:
    # Normalize each objective to [0, 100]
    mat_score = round(max(0.0, min(100.0, 100.0 - metrics.material_travel_distance_m * 0.65)), 1)
    per_score = round(max(0.0, min(100.0, 100.0 - metrics.personnel_travel_distance_m * 0.7)), 1)
    util_score = round(metrics.spatial_utilization_pct, 1)
    adj_score = round(metrics.adjacency_satisfaction_pct, 1)
    consolidation_bonus = min(12.0, metrics.shared_rooms_saved * 2.5)
    crossing_penalty = metrics.branch_crossings * 12.0
    penalty = metrics.constraint_violations * 18.0 + crossing_penalty
    composite = round(
        max(
            0.0,
            0.32 * mat_score
            + 0.18 * per_score
            + 0.25 * util_score
            + 0.25 * adj_score
            + consolidation_bonus
            - penalty,
        ),
        2,
    )
    return ObjectiveScores(
        material_flow_score=mat_score,
        personnel_flow_score=per_score,
        spatial_utilization_score=util_score,
        adjacency_score=adj_score,
        composite_score=composite,
    )


def compute_layout_similarity(a: CanonicalLayoutSchema, b: CanonicalLayoutSchema) -> float:
    """
    Computes structural & geometric similarity in [0.0, 1.0] between two layouts
    using normalized room centroids, aspect ratios, adjacency graph Jaccard, and
    equipment relative positions (never UUIDs or colors).
    """
    if not a.rooms or not b.rooms:
        return 0.0

    def norm_box(rooms: list[RoomSchema]) -> tuple[float, float, float, float]:
        min_x = min(r.x for r in rooms)
        min_y = min(r.y for r in rooms)
        max_x = max(r.x + r.length for r in rooms)
        max_y = max(r.y + r.width for r in rooms)
        return min_x, min_y, max(1.0, max_x - min_x), max(1.0, max_y - min_y)

    ax0, ay0, aw, ah = norm_box(a.rooms)
    bx0, by0, bw, bh = norm_box(b.rooms)

    # 1. Room centroid & aspect similarity matched by room name
    b_by_name = {r.name.lower(): r for r in b.rooms}
    pos_sims: list[float] = []
    for ra in a.rooms:
        rb = b_by_name.get(ra.name.lower())
        if not rb:
            pos_sims.append(0.0)
            continue
        cax = ((ra.x + ra.length / 2.0) - ax0) / aw
        cay = ((ra.y + ra.width / 2.0) - ay0) / ah
        cbx = ((rb.x + rb.length / 2.0) - bx0) / bw
        cby = ((rb.y + rb.width / 2.0) - by0) / bh
        dist = math.hypot(cax - cbx, cay - cby)
        pos_sim = max(0.0, 1.0 - dist * 1.4)
        ar_a = ra.length / max(0.5, ra.width)
        ar_b = rb.length / max(0.5, rb.width)
        ar_sim = max(0.0, 1.0 - abs(ar_a - ar_b) * 0.25)
        pos_sims.append(0.75 * pos_sim + 0.25 * ar_sim)

    geom_sim = sum(pos_sims) / len(pos_sims) if pos_sims else 0.0

    # 2. Adjacency graph Jaccard similarity
    def edge_set(layout: CanonicalLayoutSchema) -> set[tuple[str, str]]:
        rmap = {r.id: r.name.lower() for r in layout.rooms}
        edges: set[tuple[str, str]] = set()
        for c in layout.connections:
            na = rmap.get(c.fromRoomId, "")
            nb = rmap.get(c.toRoomId, "")
            if na and nb:
                edges.add((min(na, nb), max(na, nb)))
        return edges

    ea = edge_set(a)
    eb = edge_set(b)
    graph_sim = len(ea & eb) / len(ea | eb) if (ea | eb) else 1.0

    # 3. Bounding aspect ratio similarity
    bbox_ar_a = aw / ah
    bbox_ar_b = bw / bh
    bbox_sim = max(0.0, 1.0 - abs(bbox_ar_a - bbox_ar_b) * 0.2)

    return round(min(1.0, max(0.0, 0.60 * geom_sim + 0.25 * graph_sim + 0.15 * bbox_sim)), 3)


def _place_equipment_seeded(
    room: RoomSchema,
    eq_cats: Sequence[str],
    idx_offset: int,
    rng: random.Random,
) -> list[EquipmentSchema]:
    placed: list[EquipmentSchema] = []
    for i, cat in enumerate(eq_cats):
        if cat not in EQUIPMENT_SPECS:
            continue
        label, eq_l, eq_w, eq_h, m_clr, o_clr = EQUIPMENT_SPECS[cat]  # type: ignore[index]
        margin = max(m_clr, o_clr)
        fit_l = min(eq_l, max(1.0, room.length - margin * 2.0 - 0.2))
        fit_w = min(eq_w, max(1.0, room.width - margin * 2.0 - 0.2))

        slack_x = max(0.0, room.length - fit_l - margin * 2.0)
        slack_y = max(0.0, room.width - fit_w - margin * 2.0)

        # Vary placement inside valid clearance zone (left/center/right, top/center/bottom)
        frac_x = rng.choice([0.15, 0.5, 0.85])
        frac_y = rng.choice([0.2, 0.5, 0.8])
        ex = round(room.x + margin + slack_x * frac_x, 2)
        ey = round(room.y + margin + slack_y * frac_y, 2)

        placed.append(
            EquipmentSchema(
                id=f"eq-{idx_offset}-{i}-{rng.randint(1000, 9999)}",
                name=f"{label} {idx_offset + 1}",
                category=cat,  # type: ignore[arg-type]
                roomId=room.id,
                x=ex,
                y=ey,
                length=round(fit_l, 2),
                width=round(fit_w, 2),
                height=eq_h,
                rotation=rng.choice([0.0, 0.0, 0.0, 90.0]) if abs(fit_l - fit_w) < 0.2 else 0.0,
                maintenanceClearance=m_clr,
                operatorClearance=o_clr,
            )
        )
    return placed


def synthesize_candidate_with_seed(
    spec: ParsedFacilitySpec,
    seed: int,
    topology: TopologyMode,
    group_id: str | None = None,
    alt_label: str | None = None,
) -> CanonicalLayoutSchema:
    if topology == "branching_tree" or len(spec.products) >= 2:
        from .spatial_engine import build_branching_tree_layout

        return build_branching_tree_layout(
            spec,
            seed=seed,
            group_id=group_id,
            alt_label=alt_label,
        )

    rng = random.Random(seed)
    layout_id = f"layout-{uuid.uuid4().hex[:8]}"
    height = spec.facility.height or 3.6

    utility_specs = [r for r in spec.rooms if r.type == "Utility Room"]
    support_specs = [r for r in spec.rooms if r.type in ("Change Room", "PAL", "MAL")]
    process_specs = [
        r
        for r in spec.rooms
        if r.type not in ("Utility Room", "Change Room", "PAL", "MAL", "Clean Corridor")
    ]

    # Seeded structural variations while preserving process hierarchy
    proc = list(process_specs)
    if len(proc) > 2 and rng.random() < 0.45:
        proc.reverse()
    elif len(proc) > 3:
        # Local swap of adjacent process rooms for graph diversity
        swap_i = rng.randint(0, len(proc) - 2)
        proc[swap_i], proc[swap_i + 1] = proc[swap_i + 1], proc[swap_i]

    swap_wings = rng.random() < 0.5
    corr_width = rng.choice([2.8, 3.0, 3.4])
    utility_side: Literal["east", "west"] = rng.choice(["east", "west"])
    depth_scale = rng.uniform(0.82, 1.18)

    if topology == "central_core":
        iso_order = {"ISO 5": 0, "ISO 6": 1, "ISO 7": 2, "ISO 8": 3, "CNC": 4}
        ordered = sorted(proc, key=lambda r: iso_order.get(r.iso_class, 5))
        mid = max(1, len(ordered) // 2)
        north_specs = support_specs[:1] + ordered[mid:]
        south_specs = support_specs[1:] + ordered[:mid]
    else:
        mid = max(1, (len(proc) + 1) // 2)
        north_specs = [r for r in support_specs if r.type == "MAL"] + proc[:mid]
        south_specs = [r for r in support_specs if r.type != "MAL"] + proc[mid:]

    if swap_wings and topology in ("linear_spine", "u_shape"):
        north_specs, south_specs = south_specs, north_specs

    wing_depth_n = round(
        max(5.5, min(10.5, math.sqrt(max((r.area for r in north_specs), default=48.0) * 0.85) * depth_scale)),
        1,
    )
    wing_depth_s = round(
        max(5.5, min(10.5, math.sqrt(max((r.area for r in south_specs), default=48.0) * 0.85) * (2.0 - depth_scale))),
        1,
    )

    rooms: list[RoomSchema] = []
    equipment: list[EquipmentSchema] = []
    eq_counter = 0

    x_origin = 5.0 if (utility_side == "west" and utility_specs) else 0.0

    def pack_row(row_specs: list[RoomSpec], y_pos: float, depth: float, start_x: float) -> float:
        nonlocal eq_counter
        cur_x = start_x
        for rs in row_specs:
            rm_len = max(3.6, round(rs.area / depth, 2))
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
            placed = _place_equipment_seeded(rm, rs.required_equipment, eq_counter, rng)
            equipment.extend(placed)
            eq_counter += len(placed)
            cur_x += rm_len
        return cur_x - start_x

    if topology == "dual_corridor":
        middle_specs = support_specs + proc
        mid_depth = max(6.8, wing_depth_n)
        span_x = pack_row(middle_specs, corr_width, mid_depth, x_origin)
        corr_len = max(18.0, round(span_x, 2))
        rooms.append(
            RoomSchema(
                id=f"rm-mcorr-{uuid.uuid4().hex[:4]}",
                name="Material Corridor",
                type="Clean Corridor",
                x=x_origin,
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
                x=x_origin,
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
        all_non_util = support_specs + proc
        third = max(1, (len(all_non_util) + 2) // 3)
        band_a = all_non_util[:third]
        band_b = all_non_util[third : third * 2]
        band_c = all_non_util[third * 2 :]
        d_band = round(6.5 * depth_scale, 1)
        s_a = pack_row(band_a, 0.0, d_band, x_origin)
        s_b = pack_row(band_b, d_band + corr_width, d_band, x_origin)
        s_c = pack_row(band_c, d_band * 2 + corr_width, d_band, x_origin) if band_c else 0.0
        corr_len = max(16.0, round(max(s_a, s_b, s_c), 2))
        rooms.append(
            RoomSchema(
                id=f"rm-corr-{uuid.uuid4().hex[:4]}",
                name="Clean Corridor",
                type="Clean Corridor",
                x=x_origin,
                y=round(d_band, 2),
                length=corr_len,
                width=corr_width,
                height=height,
                isoClass="ISO 8",
                pressurePa=20.0,
                capacity=8,
                function="Compact central spine corridor",
            )
        )
        total_h = d_band * (3 if band_c else 2) + corr_width
    elif topology == "u_shape":
        all_non_util = support_specs + proc
        split_idx = max(1, len(all_non_util) // 2)
        top_row = all_non_util[:split_idx]
        bot_row = all_non_util[split_idx:]
        span_top = pack_row(top_row, 0.0, wing_depth_n, x_origin)
        span_bot = pack_row(bot_row, wing_depth_n + corr_width + 1.2, wing_depth_s, x_origin)
        corr_len = max(18.0, round(max(span_top, span_bot), 2))
        rooms.append(
            RoomSchema(
                id=f"rm-corr-{uuid.uuid4().hex[:4]}",
                name="Clean Corridor",
                type="Clean Corridor",
                x=x_origin,
                y=round(wing_depth_n, 2),
                length=corr_len,
                width=round(corr_width + 1.2, 2),
                height=height,
                isoClass="ISO 8",
                pressurePa=20.0,
                capacity=8,
                function="Central U-wing hall",
            )
        )
        total_h = wing_depth_n + corr_width + 1.2 + wing_depth_s
    else:
        span_n = pack_row(north_specs, 0.0, wing_depth_n, x_origin)
        span_s = pack_row(south_specs, wing_depth_n + corr_width, wing_depth_s, x_origin)
        corr_len = max(18.0, round(max(span_n, span_s), 2))
        rooms.append(
            RoomSchema(
                id=f"rm-corr-{uuid.uuid4().hex[:4]}",
                name="Clean Corridor",
                type="Clean Corridor",
                x=x_origin,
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

    # Utility bay (East or West depending on seeded configuration; stack multiple utilities without overlap)
    if utility_specs:
        u_count = len(utility_specs)
        u_band_h = round(total_h / u_count, 2)
        if utility_side == "west":
            max_u_len = max(max(4.5, round(us.area / max(u_band_h, 4.0), 2)) for us in utility_specs)
            shift = max_u_len - x_origin
            for rm in rooms:
                rm.x = round(rm.x + shift, 2)
            for eq in equipment:
                eq.x = round(eq.x + shift, 2)
            u_x = 0.0
        else:
            u_x = round(x_origin + corr_len, 2)
            max_u_len = max(max(4.5, round(us.area / max(u_band_h, 4.0), 2)) for us in utility_specs)

        cur_uy = 0.0
        for u_idx, us in enumerate(utility_specs):
            seg_h = round(total_h - cur_uy, 2) if u_idx == u_count - 1 else u_band_h
            u_room = RoomSchema(
                id=f"rm-util-{uuid.uuid4().hex[:4]}",
                name=us.name,
                type="Utility Room",
                x=u_x,
                y=round(cur_uy, 2),
                length=max_u_len,
                width=max(3.0, seg_h),
                height=max(height, 4.0),
                isoClass="CNC",
                pressurePa=0.0,
                capacity=2,
                function="AHU, WFI, and plant utilities",
            )
            rooms.append(u_room)
            placed = _place_equipment_seeded(u_room, us.required_equipment, eq_counter, rng)
            equipment.extend(placed)
            eq_counter += len(placed)
            cur_uy += seg_h

    doors, connections, flow_routes = _rebuild_flows_and_doors(rooms, topology)

    # Hard envelope fit when explicit facility length & width are requested
    from .spatial_engine import (
        ensure_full_room_connectivity,
        fit_layout_into_envelope,
        route_orthogonal_flow_points,
    )

    if spec.facility.length and spec.facility.width:
        fit_layout_into_envelope(rooms, equipment, spec.facility.length, spec.facility.width)

    # Guarantee zero landlocked/doorless rooms & orthogonal door-to-door flow routing
    ensure_full_room_connectivity(rooms, doors, connections)
    route_orthogonal_flow_points(rooms, doors, connections, flow_routes)

    # Enforce positive pressure cascade for connected cleanroom transitions when enabled
    # without weakening the downstream hard validator (validator still verifies every edge).
    if spec.constraints.enforce_pressure_zoning:
        iso_default_pa = {"ISO 5": 45.0, "ISO 6": 35.0, "ISO 7": 28.0, "ISO 8": 15.0, "CNC": 5.0}
        iso_rank = {"ISO 5": 5, "ISO 6": 6, "ISO 7": 7, "ISO 8": 8, "CNC": 9}
        for r in rooms:
            if r.type == "Utility Room":
                r.pressurePa = 0.0
            elif r.type == "Clean Corridor":
                r.pressurePa = 20.0 if r.isoClass == "ISO 8" else iso_default_pa.get(r.isoClass, 20.0)
            else:
                target_pa = iso_default_pa.get(r.isoClass, 15.0)
                if r.pressurePa < target_pa and r.isoClass in ("ISO 5", "ISO 6", "ISO 7"):
                    r.pressurePa = target_pa
        rm_map = {r.id: r for r in rooms}
        # Two relaxation passes over edges so cleaner rooms always exceed dirtier neighbors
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


def generate_diverse_layout(
    spec: ParsedFacilitySpec,
    recent_layouts: list[CanonicalLayoutSchema] | None = None,
    config: GenerationConfig | None = None,
) -> tuple[
    CanonicalLayoutSchema,
    GenerationMetrics,
    ValidationReport,
    ObjectiveScores,
    GenerationConfig,
    float | None,
    bool,
    str | None,
]:
    cfg = config or GenerationConfig(seed=secrets.randbelow(2**31 - 1) + 1)
    recent = recent_layouts or []
    rng = random.Random(cfg.seed)

    base_topo: TopologyMode = spec.facility.topology  # type: ignore[assignment]
    if base_topo == "branching_tree" or len(spec.products) >= 2:
        topo_pool: list[TopologyMode] = ["branching_tree"]
    else:
        non_branch_topos: list[TopologyMode] = [
            t for t in ALL_TOPOLOGIES if t != "branching_tree"
        ]
        topo_pool = (
            [base_topo, *[t for t in non_branch_topos if t != base_topo]]
            if cfg.explore_topologies
            else [base_topo]
        )

    best_overall: tuple[
        float,
        CanonicalLayoutSchema,
        GenerationMetrics,
        ValidationReport,
        ObjectiveScores,
        float | None,
    ] | None = None

    failure_reasons: list[str] = []

    for attempt in range(cfg.max_diversity_attempts):
        candidates: list[
            tuple[
                float,
                CanonicalLayoutSchema,
                GenerationMetrics,
                ValidationReport,
                ObjectiveScores,
                float | None,
            ]
        ] = []

        for idx in range(cfg.population_size):
            cand_seed = rng.randint(1, 2**31 - 1)
            # First attempt prefers base topology + neighbors; later attempts broaden topologies
            topo = topo_pool[(idx + attempt) % len(topo_pool)] if (idx > 0 or attempt > 0) else base_topo
            cand = synthesize_candidate_with_seed(spec, seed=cand_seed, topology=topo)
            metrics, validation = evaluate_layout_engineering(cand)
            scores = compute_objective_scores(metrics)

            # Penalize extreme "snake-like" aspect ratios (> 2.5 or < 0.4)
            if cand.rooms:
                bw = max(r.x + r.length for r in cand.rooms) - min(r.x for r in cand.rooms)
                bh = max(r.y + r.width for r in cand.rooms) - min(r.y for r in cand.rooms)
                ar = max(bw, bh) / max(1.0, min(bw, bh))
                if ar > 2.5:
                    penalty = round((ar - 2.5) * 14.0, 2)
                    scores.composite_score = round(max(0.0, scores.composite_score - penalty), 2)

            # Hard constraint gate: must be feasible
            if not validation.feasible:
                if len(failure_reasons) < 5:
                    fails = [f"{i.title}: {i.detail}" for i in validation.items if i.severity == "FAIL"]
                    if fails:
                        failure_reasons.append(f"[{topo}] {fails[0]}")
                continue

            max_sim: float | None = None
            if recent:
                max_sim = max(compute_layout_similarity(cand, prev) for prev in recent)

            candidates.append((scores.composite_score, cand, metrics, validation, scores, max_sim))

        if not candidates:
            continue

        # Sort by composite score descending
        candidates.sort(key=lambda c: c[0], reverse=True)
        if best_overall is None or candidates[0][0] > best_overall[0]:
            best_overall = candidates[0]

        # Pick highest-scoring candidate that satisfies diversity threshold
        diverse = [
            c for c in candidates if c[5] is None or c[5] <= cfg.similarity_threshold
        ]
        if diverse:
            chosen = diverse[0]
            return (
                chosen[1],
                chosen[2],
                chosen[3],
                chosen[4],
                cfg,
                chosen[5],
                True,
                None,
            )

    if best_overall is None:
        detail = f" Sample failures: {'; '.join(failure_reasons)}" if failure_reasons else ""
        raise ValueError(
            f"Unable to synthesize a feasible layout satisfying hard engineering constraints.{detail}"
        )

    return (
        best_overall[1],
        best_overall[2],
        best_overall[3],
        best_overall[4],
        cfg,
        best_overall[5],
        False,
        (
            f"Diversity target (similarity <= {cfg.similarity_threshold:.2f}) could not be met "
            f"after {cfg.max_diversity_attempts} candidate cycles; returned best feasible layout "
            f"(similarity {best_overall[5]:.2f})."
        ),
    )


def generate_diverse_alternatives(
    spec: ParsedFacilitySpec,
    seed: int | None = None,
) -> tuple[list[AlternativeCandidate], int]:
    used_seed = seed if seed is not None else secrets.randbelow(2**31 - 1) + 1
    rng = random.Random(used_seed)
    group_id = f"grp-{uuid.uuid4().hex[:8]}"

    # Force 3 genuinely distinct topologies for Alternatives A, B, and C
    chosen_topos: list[TopologyMode] = [
        "branching_tree",   # Alt A: Central Vertical Corridor Spine (balanced flow)
        "u_shape",          # Alt B: Horizontal Dual-Wing / U-Shape Corridor
        "compact_grid",     # Alt C: Compact Perimeter-Utility Grid
    ]

    alts: list[AlternativeCandidate] = []
    for label, topo in zip(["A", "B", "C"], chosen_topos):
        cand_seed = rng.randint(1, 2**31 - 1)
        if topo == "branching_tree":
            from .spatial_engine import build_branching_tree_layout

            cand = build_branching_tree_layout(
                spec,
                seed=cand_seed,
                group_id=group_id,
                alt_label=label,
            )
        else:
            cand = synthesize_candidate_with_seed(
                spec,
                seed=cand_seed,
                topology=topo,
                group_id=group_id,
                alt_label=label,
            )
        metrics, validation = evaluate_layout_engineering(cand)
        alts.append(
            AlternativeCandidate(
                label=label,
                layout=cand,
                metrics=metrics,
                validation=validation,
            )
        )
    return alts, used_seed
