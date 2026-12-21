import {
  DEFAULT_PRESSURE_RULE,
  EQUIPMENT_LIBRARY,
  ISO_RANK,
} from "../config/pharmaConfig";
import type {
  CanonicalLayout,
  ComplianceResult,
  ComplianceRuleDef,
  Room,
} from "../types/layout";
import {
  computeRoomArea,
  deriveAdjacencyGraph,
  detectCrossFlowIntersections,
  findOverlappingRoomPairs,
  isEquipmentInsideRoom,
} from "./geometry";

export const COMPLIANCE_RULE_REGISTRY: ComplianceRuleDef[] = [
  {
    id: "RULE-OVERLAP",
    title: "Room Spatial Non-Overlap",
    description: "Rooms should not overlap in 2D plan unless explicitly permitted.",
    category: "adjacency",
  },
  {
    id: "RULE-SEPARATION",
    title: "High-Grade / Low-Grade Separation",
    description: "Aseptic Filling (ISO 5) must not connect directly to Raw Material Storage or Utility Room.",
    category: "separation",
  },
  {
    id: "RULE-FLOW-CROSS",
    title: "Material / Personnel Cross-Flow",
    description: "Material and personnel flow paths should not intersect on the floorplan.",
    category: "flow",
  },
  {
    id: "RULE-ISO-TRANSITION",
    title: "ISO Class Transition",
    description: "Adjacent connected rooms must follow allowed ISO class transitions or use an airlock.",
    category: "zoning",
  },
  {
    id: "RULE-PRESSURE-CASCADE",
    title: "Pressure Cascade Differential",
    description: "Higher cleanliness classes must maintain positive pressure differential over lower-class neighbors.",
    category: "pressure",
  },
  {
    id: "RULE-AIRLOCK-REQ",
    title: "PAL / MAL Airlock Availability",
    description: "Critical room types and large ISO class jumps require an assigned or connected PAL/MAL airlock.",
    category: "airlock",
  },
  {
    id: "RULE-EQUIP-COMPAT",
    title: "Equipment-to-Room Compatibility",
    description: "Equipment categories should be placed in compatible room types.",
    category: "equipment",
  },
  {
    id: "RULE-CLEARANCE",
    title: "Equipment Containment & Clearances",
    description: "Equipment footprint and maintenance/operator clearances must fit inside the assigned room.",
    category: "clearance",
  },
  {
    id: "RULE-SPACE-CAP",
    title: "Space Allocation per Operator",
    description: "Rooms with capacity > 0 should provide at least 3.0 m² per occupant.",
    category: "space",
  },
  {
    id: "RULE-CONNECTIVITY",
    title: "Facility Graph Connectivity",
    description: "Classified rooms (excluding Utility Room) should be reachable via doors or connections.",
    category: "connectivity",
  },
];

export function evaluateCompliance(layout: CanonicalLayout): ComplianceResult[] {
  const results: ComplianceResult[] = [];
  const rule = layout.pressureRules[0] ?? DEFAULT_PRESSURE_RULE;
  const roomMap = new Map<string, Room>(layout.rooms.map((r) => [r.id, r]));
  const adjacency = deriveAdjacencyGraph(layout.rooms, layout.doors, layout.connections);

  // 1. Room overlap
  const overlaps = findOverlappingRoomPairs(layout.rooms);
  if (overlaps.length > 0 && !layout.allowRoomOverlap) {
    for (const [a, b] of overlaps) {
      results.push({
        id: `res-overlap-${a.id}-${b.id}`,
        ruleId: "RULE-OVERLAP",
        title: "Room Spatial Non-Overlap",
        severity: "FAIL",
        message: `"${a.name}" overlaps with "${b.name}". Adjust coordinates or enable overlap override.`,
        affectedRoomIds: [a.id, b.id],
        affectedEquipmentIds: [],
        affectedFlowIds: [],
      });
    }
  } else {
    results.push({
      id: "res-overlap-pass",
      ruleId: "RULE-OVERLAP",
      title: "Room Spatial Non-Overlap",
      severity: "PASS",
      message:
        overlaps.length > 0
          ? `${overlaps.length} overlap(s) present (explicitly permitted).`
          : "No overlapping rooms detected.",
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }

  // 2. Topological separation (Aseptic Filling vs Raw Material / Utility)
  const prohibitedDirect = new Set(["Raw Material Storage", "Utility Room"]);
  const sepViolations: string[] = [];
  for (const edge of adjacency) {
    if (edge.via === "shared_wall") continue;
    const ra = roomMap.get(edge.fromRoomId);
    const rb = roomMap.get(edge.toRoomId);
    if (!ra || !rb) continue;
    if (
      (ra.type === "Aseptic Filling" && prohibitedDirect.has(rb.type)) ||
      (rb.type === "Aseptic Filling" && prohibitedDirect.has(ra.type))
    ) {
      sepViolations.push(`${ra.name} <-> ${rb.name}`);
      results.push({
        id: `res-sep-${ra.id}-${rb.id}`,
        ruleId: "RULE-SEPARATION",
        title: "High-Grade / Low-Grade Separation",
        severity: "FAIL",
        message: `Prohibited direct connection between "${ra.name}" (${ra.type}) and "${rb.name}" (${rb.type}).`,
        affectedRoomIds: [ra.id, rb.id],
        affectedEquipmentIds: [],
        affectedFlowIds: [],
      });
    }
  }
  if (sepViolations.length === 0) {
    results.push({
      id: "res-sep-pass",
      ruleId: "RULE-SEPARATION",
      title: "High-Grade / Low-Grade Separation",
      severity: "PASS",
      message: "No prohibited direct connections between critical aseptic and raw/utility zones.",
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }

  // 3. Cross-flow detection
  const crossHits = detectCrossFlowIntersections(layout.flowRoutes);
  if (crossHits.length > 0) {
    const affectedFlows = Array.from(
      new Set(crossHits.flatMap((h) => [h.materialFlowId, h.personnelFlowId]))
    );
    results.push({
      id: "res-flow-cross-fail",
      ruleId: "RULE-FLOW-CROSS",
      title: "Material / Personnel Cross-Flow",
      severity: "WARNING",
      message: `Detected ${crossHits.length} intersection(s) between material and personnel flow routes.`,
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: affectedFlows,
    });
  } else {
    results.push({
      id: "res-flow-cross-pass",
      ruleId: "RULE-FLOW-CROSS",
      title: "Material / Personnel Cross-Flow",
      severity: "PASS",
      message:
        layout.flowRoutes.length === 0
          ? "No flow routes defined yet."
          : "Material and personnel flow routes do not intersect.",
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }

  // 4 & 5. ISO class transitions and Pressure cascade on connected edges
  let isoIssueCount = 0;
  let pressureIssueCount = 0;
  for (const edge of adjacency) {
    if (edge.via === "shared_wall") continue;
    const ra = roomMap.get(edge.fromRoomId);
    const rb = roomMap.get(edge.toRoomId);
    if (!ra || !rb) continue;

    const rankA = ISO_RANK[ra.isoClass];
    const rankB = ISO_RANK[rb.isoClass];
    const rankDiff = Math.abs(rankA - rankB);
    const eitherAirlock = ra.type === "MAL" || ra.type === "PAL" || rb.type === "MAL" || rb.type === "PAL";

    if (rankDiff > rule.maxIsoJumpWithoutAirlock && !eitherAirlock) {
      isoIssueCount++;
      results.push({
        id: `res-iso-${ra.id}-${rb.id}`,
        ruleId: "RULE-ISO-TRANSITION",
        title: "ISO Class Transition",
        severity: "FAIL",
        message: `"${ra.name}" (${ra.isoClass}) connects directly to "${rb.name}" (${rb.isoClass}) without a PAL/MAL airlock.`,
        affectedRoomIds: [ra.id, rb.id],
        affectedEquipmentIds: [],
        affectedFlowIds: [],
      });
    }

    if (rankA !== rankB) {
      const cleaner = rankA < rankB ? ra : rb;
      const dirtier = rankA < rankB ? rb : ra;
      const diffPa = cleaner.pressurePa - dirtier.pressurePa;
      const requiredMin = rankDiff >= 2 ? rule.highCascadeDifferentialPa : rule.minDifferentialPa;

      if (diffPa <= 0) {
        pressureIssueCount++;
        results.push({
          id: `res-press-inv-${cleaner.id}-${dirtier.id}`,
          ruleId: "RULE-PRESSURE-CASCADE",
          title: "Pressure Cascade Differential",
          severity: "FAIL",
          message: `Inverted/zero cascade: "${cleaner.name}" (${cleaner.isoClass}, ${cleaner.pressurePa} Pa) is not at higher pressure than "${dirtier.name}" (${dirtier.isoClass}, ${dirtier.pressurePa} Pa).`,
          affectedRoomIds: [cleaner.id, dirtier.id],
          affectedEquipmentIds: [],
          affectedFlowIds: [],
        });
      } else if (diffPa < requiredMin) {
        pressureIssueCount++;
        results.push({
          id: `res-press-low-${cleaner.id}-${dirtier.id}`,
          ruleId: "RULE-PRESSURE-CASCADE",
          title: "Pressure Cascade Differential",
          severity: "WARNING",
          message: `Low pressure differential (${diffPa.toFixed(1)} Pa < ${requiredMin} Pa rule) between "${cleaner.name}" and "${dirtier.name}".`,
          affectedRoomIds: [cleaner.id, dirtier.id],
          affectedEquipmentIds: [],
          affectedFlowIds: [],
        });
      }
    }
  }
  if (isoIssueCount === 0) {
    results.push({
      id: "res-iso-pass",
      ruleId: "RULE-ISO-TRANSITION",
      title: "ISO Class Transition",
      severity: "PASS",
      message: "All connected ISO class transitions satisfy airlock jump rules.",
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }
  if (pressureIssueCount === 0) {
    results.push({
      id: "res-press-pass",
      ruleId: "RULE-PRESSURE-CASCADE",
      title: "Pressure Cascade Differential",
      severity: "PASS",
      message: `All connected room pairs meet the configured pressure cascade (>= ${rule.minDifferentialPa} Pa).`,
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }

  // 6. PAL / MAL availability for required room types
  let airlockMissing = 0;
  for (const room of layout.rooms) {
    if (!rule.airlockRequiredRoomTypes.includes(room.type)) continue;
    const hasAssigned = Boolean(room.assignedAirlockId && roomMap.has(room.assignedAirlockId));
    const hasConnectedAirlock = adjacency.some((e) => {
      if (e.via === "shared_wall") return false;
      const otherId = e.fromRoomId === room.id ? e.toRoomId : e.toRoomId === room.id ? e.fromRoomId : null;
      if (!otherId) return false;
      const other = roomMap.get(otherId);
      return other?.type === "PAL" || other?.type === "MAL";
    });
    if (!hasAssigned && !hasConnectedAirlock) {
      airlockMissing++;
      results.push({
        id: `res-airlock-${room.id}`,
        ruleId: "RULE-AIRLOCK-REQ",
        title: "PAL / MAL Airlock Availability",
        severity: "WARNING",
        message: `"${room.name}" (${room.type}) has no assigned or connected PAL/MAL airlock.`,
        affectedRoomIds: [room.id],
        affectedEquipmentIds: [],
        affectedFlowIds: [],
      });
    }
  }
  if (airlockMissing === 0) {
    results.push({
      id: "res-airlock-pass",
      ruleId: "RULE-AIRLOCK-REQ",
      title: "PAL / MAL Airlock Availability",
      severity: "PASS",
      message: "All critical room types have an assigned or connected PAL/MAL airlock.",
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }

  // 7 & 8. Equipment compatibility and containment/clearance
  let compatIssues = 0;
  let clearanceIssues = 0;
  for (const eq of layout.equipment) {
    const spec = EQUIPMENT_LIBRARY[eq.category];
    const room = roomMap.get(eq.roomId);
    if (!room) {
      compatIssues++;
      results.push({
        id: `res-eq-orphean-${eq.id}`,
        ruleId: "RULE-EQUIP-COMPAT",
        title: "Equipment-to-Room Compatibility",
        severity: "FAIL",
        message: `Equipment "${eq.name}" references missing room "${eq.roomId}".`,
        affectedRoomIds: [],
        affectedEquipmentIds: [eq.id],
        affectedFlowIds: [],
      });
      continue;
    }

    if (spec && !spec.compatibleRoomTypes.includes(room.type)) {
      compatIssues++;
      results.push({
        id: `res-eq-compat-${eq.id}`,
        ruleId: "RULE-EQUIP-COMPAT",
        title: "Equipment-to-Room Compatibility",
        severity: "WARNING",
        message: `"${eq.name}" (${spec.label}) is placed in "${room.name}" (${room.type}); expected: ${spec.compatibleRoomTypes.join(", ")}.`,
        affectedRoomIds: [room.id],
        affectedEquipmentIds: [eq.id],
        affectedFlowIds: [],
      });
    }

    if (!eq.allowOutsideRoom && !isEquipmentInsideRoom(eq, room, 0)) {
      clearanceIssues++;
      results.push({
        id: `res-eq-out-${eq.id}`,
        ruleId: "RULE-CLEARANCE",
        title: "Equipment Containment & Clearances",
        severity: "FAIL",
        message: `"${eq.name}" extends outside "${room.name}".`,
        affectedRoomIds: [room.id],
        affectedEquipmentIds: [eq.id],
        affectedFlowIds: [],
      });
    } else if (!eq.allowOutsideRoom) {
      const reqMargin = Math.max(eq.maintenanceClearance, eq.operatorClearance);
      if (reqMargin > 0 && !isEquipmentInsideRoom(eq, room, reqMargin)) {
        clearanceIssues++;
        results.push({
          id: `res-eq-clr-${eq.id}`,
          ruleId: "RULE-CLEARANCE",
          title: "Equipment Containment & Clearances",
          severity: "WARNING",
          message: `"${eq.name}" clearance envelope (${reqMargin.toFixed(2)} m) encroaches on "${room.name}" walls.`,
          affectedRoomIds: [room.id],
          affectedEquipmentIds: [eq.id],
          affectedFlowIds: [],
        });
      }
    }
  }
  if (compatIssues === 0) {
    results.push({
      id: "res-eq-compat-pass",
      ruleId: "RULE-EQUIP-COMPAT",
      title: "Equipment-to-Room Compatibility",
      severity: "PASS",
      message: "All equipment items are placed in compatible room types.",
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }
  if (clearanceIssues === 0) {
    results.push({
      id: "res-eq-clr-pass",
      ruleId: "RULE-CLEARANCE",
      title: "Equipment Containment & Clearances",
      severity: "PASS",
      message: "All equipment footprints and clearance envelopes fit within their rooms.",
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }

  // 9. Space allocation per operator
  let spaceIssues = 0;
  for (const room of layout.rooms) {
    if (room.capacity > 0) {
      const area = computeRoomArea(room);
      const areaPerPerson = area / room.capacity;
      if (areaPerPerson < 3.0) {
        spaceIssues++;
        results.push({
          id: `res-space-${room.id}`,
          ruleId: "RULE-SPACE-CAP",
          title: "Space Allocation per Operator",
          severity: "WARNING",
          message: `"${room.name}" provides ${areaPerPerson.toFixed(1)} m²/person (${area.toFixed(1)} m² for ${room.capacity} staff; < 3.0 m²).`,
          affectedRoomIds: [room.id],
          affectedEquipmentIds: [],
          affectedFlowIds: [],
        });
      }
    }
  }
  if (spaceIssues === 0) {
    results.push({
      id: "res-space-pass",
      ruleId: "RULE-SPACE-CAP",
      title: "Space Allocation per Operator",
      severity: "PASS",
      message: "All rooms meet minimum space allocation (>= 3.0 m² per occupant).",
      affectedRoomIds: [],
      affectedEquipmentIds: [],
      affectedFlowIds: [],
    });
  }

  // 10. Connectivity check (excluding Utility Room)
  const classifiedRooms = layout.rooms.filter((r) => r.type !== "Utility Room");
  if (classifiedRooms.length > 1) {
    const activeEdges = adjacency.filter((e) => e.via !== "shared_wall");
    const adjMap = new Map<string, Set<string>>();
    for (const r of classifiedRooms) adjMap.set(r.id, new Set());
    for (const e of activeEdges) {
      adjMap.get(e.fromRoomId)?.add(e.toRoomId);
      adjMap.get(e.toRoomId)?.add(e.fromRoomId);
    }

    const visited = new Set<string>();
    const queue = [classifiedRooms[0].id];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      for (const nxt of adjMap.get(curr) ?? []) {
        if (!visited.has(nxt)) queue.push(nxt);
      }
    }

    const disconnected = classifiedRooms.filter((r) => !visited.has(r.id));
    if (disconnected.length > 0) {
      for (const rm of disconnected) {
        const degree = adjMap.get(rm.id)?.size ?? 0;
        results.push({
          id: `res-isolated-${rm.id}`,
          ruleId: "RULE-CONNECTIVITY",
          title: degree === 0 ? "Isolated Room" : "Disconnected Zone",
          severity: degree === 0 ? "FAIL" : "WARNING",
          message:
            degree === 0
              ? `"${rm.name}" is isolated — detached from other rooms with no door or corridor pathway to reach it.`
              : `"${rm.name}" has no pathway connecting it to the main facility graph.`,
          affectedRoomIds: [rm.id],
          affectedEquipmentIds: [],
          affectedFlowIds: [],
        });
      }
    } else {
      results.push({
        id: "res-conn-pass",
        ruleId: "RULE-CONNECTIVITY",
        title: "Facility Graph Connectivity",
        severity: "PASS",
        message: "All classified rooms are connected in the facility adjacency graph.",
        affectedRoomIds: [],
        affectedEquipmentIds: [],
        affectedFlowIds: [],
      });
    }
  }

  return results;
}
