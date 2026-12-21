import { DEFAULT_PRESSURE_RULE } from "../config/pharmaConfig";
import type { CanonicalLayout, Room } from "../types/layout";

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function asNumber(val: unknown, field: string): number {
  if (typeof val !== "number" || Number.isNaN(val) || !Number.isFinite(val)) {
    throw new Error(`Invalid numeric field: ${field}`);
  }
  return val;
}

function asString(val: unknown, field: string): string {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`Invalid string field: ${field}`);
  }
  return val;
}

/**
 * Validates and adapts raw JSON (from generator, backend, or file import)
 * into the canonical CanonicalLayout model.
 */
export function adaptToCanonicalLayout(raw: unknown): CanonicalLayout {
  if (!isRecord(raw)) {
    throw new Error("Layout JSON must be an object");
  }

  const id = asString(raw.id ?? `layout-${Date.now()}`, "id");
  const name = asString(raw.name ?? "Imported Layout", "name");

  if (!Array.isArray(raw.rooms)) {
    throw new Error("Layout JSON must contain a 'rooms' array");
  }

  const rooms: Room[] = raw.rooms.map((r, idx) => {
    if (!isRecord(r)) throw new Error(`rooms[${idx}] must be an object`);
    const length = asNumber(r.length, `rooms[${idx}].length`);
    const width = asNumber(r.width, `rooms[${idx}].width`);
    const height = typeof r.height === "number" ? asNumber(r.height, `rooms[${idx}].height`) : 3.2;
    if (length <= 0 || width <= 0 || height <= 0) {
      throw new Error(`rooms[${idx}] dimensions must be positive`);
    }
    return {
      id: asString(r.id, `rooms[${idx}].id`),
      name: asString(r.name, `rooms[${idx}].name`),
      type: asString(r.type, `rooms[${idx}].type`) as Room["type"],
      x: asNumber(r.x, `rooms[${idx}].x`),
      y: asNumber(r.y, `rooms[${idx}].y`),
      length,
      width,
      height,
      rotation: typeof r.rotation === "number" ? r.rotation : 0,
      isoClass: (typeof r.isoClass === "string" ? r.isoClass : "ISO 8") as Room["isoClass"],
      pressurePa: typeof r.pressurePa === "number" ? r.pressurePa : 15,
      capacity: typeof r.capacity === "number" ? r.capacity : 2,
      function: typeof r.function === "string" ? r.function : "",
      assignedAirlockId: typeof r.assignedAirlockId === "string" ? r.assignedAirlockId : null,
      connectedRoomIds: Array.isArray(r.connectedRoomIds)
        ? r.connectedRoomIds.filter((c): c is string => typeof c === "string")
        : [],
      lineRole: typeof r.lineRole === "string" ? (r.lineRole as Room["lineRole"]) : null,
      servedProducts: Array.isArray(r.servedProducts)
        ? r.servedProducts.filter((p): p is string => typeof p === "string")
        : [],
      thermalOrChemicalTag:
        typeof r.thermalOrChemicalTag === "string" ? r.thermalOrChemicalTag : null,
      isDivergencePoint: Boolean(r.isDivergencePoint),
    };
  });

  const equipment = Array.isArray(raw.equipment)
    ? raw.equipment.map((eq, idx) => {
        if (!isRecord(eq)) throw new Error(`equipment[${idx}] must be an object`);
        const length = asNumber(eq.length, `equipment[${idx}].length`);
        const width = asNumber(eq.width, `equipment[${idx}].width`);
        const height = asNumber(eq.height, `equipment[${idx}].height`);
        if (length <= 0 || width <= 0 || height <= 0) {
          throw new Error(`equipment[${idx}] dimensions must be positive`);
        }
        return {
          id: asString(eq.id, `equipment[${idx}].id`),
          name: asString(eq.name, `equipment[${idx}].name`),
          category: asString(eq.category, `equipment[${idx}].category`) as CanonicalLayout["equipment"][number]["category"],
          roomId: asString(eq.roomId, `equipment[${idx}].roomId`),
          x: asNumber(eq.x, `equipment[${idx}].x`),
          y: asNumber(eq.y, `equipment[${idx}].y`),
          length,
          width,
          height,
          rotation: typeof eq.rotation === "number" ? eq.rotation : 0,
          maintenanceClearance: typeof eq.maintenanceClearance === "number" ? eq.maintenanceClearance : 0.8,
          operatorClearance: typeof eq.operatorClearance === "number" ? eq.operatorClearance : 1.0,
          allowOutsideRoom: Boolean(eq.allowOutsideRoom),
        };
      })
    : [];

  const doors = Array.isArray(raw.doors)
    ? (raw.doors as CanonicalLayout["doors"])
    : [];

  const connections = Array.isArray(raw.connections)
    ? (raw.connections as CanonicalLayout["connections"])
    : [];

  const flowRoutes = Array.isArray(raw.flowRoutes)
    ? (raw.flowRoutes as CanonicalLayout["flowRoutes"])
    : [];

  const pressureRules =
    Array.isArray(raw.pressureRules) && raw.pressureRules.length > 0
      ? (raw.pressureRules as CanonicalLayout["pressureRules"])
      : [DEFAULT_PRESSURE_RULE];

  return {
    id,
    name,
    alternativeLabel: typeof raw.alternativeLabel === "string" ? raw.alternativeLabel : null,
    alternativeGroup: typeof raw.alternativeGroup === "string" ? raw.alternativeGroup : null,
    isPreferred: Boolean(raw.isPreferred),
    units: "m",
    coordinateSystem:
      typeof raw.coordinateSystem === "string"
        ? raw.coordinateSystem
        : "2D_plan_x_right_y_down_3D_y_up",
    allowRoomOverlap: Boolean(raw.allowRoomOverlap),
    rooms,
    equipment,
    doors,
    connections,
    flowRoutes,
    pressureRules,
    products: Array.isArray(raw.products)
      ? (raw.products as CanonicalLayout["products"])
      : [],
    processGraph: isRecord(raw.processGraph)
      ? (raw.processGraph as unknown as CanonicalLayout["processGraph"])
      : null,
    divergenceSummary:
      typeof raw.divergenceSummary === "string" ? raw.divergenceSummary : null,
  };
}
