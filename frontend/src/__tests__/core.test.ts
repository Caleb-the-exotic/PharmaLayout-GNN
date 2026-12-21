import { describe, expect, it } from "vitest";
import { DEFAULT_PRESSURE_RULE } from "../config/pharmaConfig";
import { useLayoutStore } from "../store/useLayoutStore";
import type { CanonicalLayout, Room } from "../types/layout";
import { adaptToCanonicalLayout } from "../utils/adapter";
import { evaluateCompliance } from "../utils/compliance";
import {
  displayToMeters,
  metersToDisplay,
  planRectCenterToWorld3D,
  planRotationDegToWorldRadY,
  planToWorld3D,
  world3DToPlan,
} from "../utils/coordinates";
import {
  computeRoomArea,
  computeTotalArea,
  deriveAdjacencyGraph,
  detectCrossFlowIntersections,
  findOverlappingRoomPairs,
} from "../utils/geometry";

function makeRoom(overrides: Partial<Room>): Room {
  return {
    id: "rm-1",
    name: "Room 1",
    type: "Compounding",
    x: 0,
    y: 0,
    length: 6,
    width: 4,
    height: 3.2,
    rotation: 0,
    isoClass: "ISO 7",
    pressurePa: 30,
    capacity: 2,
    function: "Compounding",
    assignedAirlockId: null,
    connectedRoomIds: [],
    ...overrides,
  };
}

function makeBaseLayout(): CanonicalLayout {
  return {
    id: "test-layout",
    name: "Test Facility",
    alternativeLabel: "A",
    alternativeGroup: "grp-1",
    isPreferred: false,
    units: "m",
    coordinateSystem: "2D_plan_x_right_y_down_3D_y_up",
    allowRoomOverlap: false,
    rooms: [
      makeRoom({ id: "rm-a", name: "Aseptic", type: "Aseptic Filling", x: 0, y: 0, length: 6, width: 5, isoClass: "ISO 5", pressurePa: 45 }),
      makeRoom({ id: "rm-b", name: "PAL", type: "PAL", x: 6, y: 0, length: 4, width: 5, isoClass: "ISO 7", pressurePa: 25 }),
    ],
    equipment: [],
    doors: [
      {
        id: "dr-1",
        roomId: "rm-a",
        connectedRoomId: "rm-b",
        wall: "east",
        position: 0.5,
        width: 1.2,
        swingDirection: "inward_right",
        doorType: "interlock",
      },
    ],
    connections: [{ id: "cn-1", fromRoomId: "rm-a", toRoomId: "rm-b", connectionType: "airlock" }],
    flowRoutes: [],
    pressureRules: [DEFAULT_PRESSURE_RULE],
  };
}

describe("Coordinate & Unit Conversions", () => {
  it("converts metres to feet and back accurately", () => {
    const feet = metersToDisplay(10, "ft");
    expect(feet).toBeCloseTo(32.8084, 3);
    expect(displayToMeters(feet, "ft")).toBeCloseTo(10, 5);
    expect(metersToDisplay(10, "m")).toBe(10);
  });

  it("maps 2D plan (x, y) to 3D world (x, elevation, y) and back", () => {
    const world = planToWorld3D(12.5, 8.0, 1.5);
    expect(world).toEqual([12.5, 1.5, 8.0]);
    expect(world3DToPlan(world[0], world[2])).toEqual({ x: 12.5, y: 8.0 });

    const center3d = planRectCenterToWorld3D(2, 4, 6, 8, 0);
    expect(center3d).toEqual([5, 0, 8]);
    expect(planRotationDegToWorldRadY(90)).toBeCloseTo(-Math.PI / 2, 6);
  });
});

describe("Geometry Pure Functions", () => {
  it("computes room and total areas", () => {
    const r1 = makeRoom({ length: 5, width: 4 });
    const r2 = makeRoom({ id: "rm-2", length: 6, width: 3 });
    expect(computeRoomArea(r1)).toBe(20);
    expect(computeTotalArea([r1, r2])).toBe(38);
  });

  it("detects overlapping rooms and ignores touching rooms", () => {
    const r1 = makeRoom({ id: "r1", x: 0, y: 0, length: 5, width: 5 });
    const r2 = makeRoom({ id: "r2", x: 5, y: 0, length: 5, width: 5 }); // touching
    const r3 = makeRoom({ id: "r3", x: 4, y: 1, length: 4, width: 4 }); // overlapping r1 & r2
    expect(findOverlappingRoomPairs([r1, r2])).toHaveLength(0);
    expect(findOverlappingRoomPairs([r1, r3])).toHaveLength(1);
  });

  it("derives adjacency graph from doors, connections, and shared walls", () => {
    const layout = makeBaseLayout();
    const edges = deriveAdjacencyGraph(layout.rooms, layout.doors, layout.connections);
    expect(edges).toHaveLength(1);
    expect(edges[0].via).toBe("door");
  });

  it("detects material and personnel cross-flow intersections", () => {
    const hits = detectCrossFlowIntersections([
      {
        id: "fl-m",
        name: "Mat",
        type: "material",
        points: [
          { x: 0, y: 5 },
          { x: 10, y: 5 },
        ],
        roomIds: [],
      },
      {
        id: "fl-p",
        name: "Per",
        type: "personnel",
        points: [
          { x: 5, y: 0 },
          { x: 5, y: 10 },
        ],
        roomIds: [],
      },
    ]);
    expect(hits).toHaveLength(1);
    expect(hits[0].point.x).toBeCloseTo(5, 4);
    expect(hits[0].point.y).toBeCloseTo(5, 4);
  });
});

describe("Compliance Engine (Conceptual Rule-Based Validation)", () => {
  it("flags inverted pressure cascade between connected rooms", () => {
    const layout = makeBaseLayout();
    layout.rooms[0].pressurePa = 10; // ISO 5 lower than ISO 7 (25 Pa)
    const results = evaluateCompliance(layout);
    const pressureFail = results.find(
      (r) => r.ruleId === "RULE-PRESSURE-CASCADE" && r.severity === "FAIL"
    );
    expect(pressureFail).toBeDefined();
  });

  it("passes valid cascade when ISO 5 is +20 Pa above ISO 7 via PAL", () => {
    const layout = makeBaseLayout();
    const results = evaluateCompliance(layout);
    const fails = results.filter((r) => r.severity === "FAIL");
    expect(fails).toHaveLength(0);
  });
});

describe("JSON Adapter Round-Trip & Undo/Redo", () => {
  it("round-trips canonical layout JSON cleanly", () => {
    const layout = makeBaseLayout();
    const raw = JSON.parse(JSON.stringify(layout)) as unknown;
    const adapted = adaptToCanonicalLayout(raw);
    expect(adapted.id).toBe(layout.id);
    expect(adapted.rooms).toHaveLength(2);
    expect(adapted.units).toBe("m");
  });

  it("supports command-based undo and redo in Zustand store", () => {
    const layout = makeBaseLayout();
    useLayoutStore.setState({
      layout,
      undoStack: [],
      redoStack: [],
    });

    useLayoutStore.getState().updateRoom("rm-a", { name: "Renamed Aseptic" });
    expect(useLayoutStore.getState().layout?.rooms[0].name).toBe("Renamed Aseptic");
    expect(useLayoutStore.getState().undoStack).toHaveLength(1);

    useLayoutStore.getState().undo();
    expect(useLayoutStore.getState().layout?.rooms[0].name).toBe("Aseptic");
    expect(useLayoutStore.getState().redoStack).toHaveLength(1);

    useLayoutStore.getState().redo();
    expect(useLayoutStore.getState().layout?.rooms[0].name).toBe("Renamed Aseptic");
  });

  it("preserves branching metadata and defines color-coded branch flow styles", async () => {
    const { BRANCH_FLOW_STYLES } = await import("../config/pharmaConfig");
    expect(BRANCH_FLOW_STYLES.shared_upstream.dashed).toBe(false);
    expect(BRANCH_FLOW_STYLES.heating.dashed).toBe(true);
    expect(BRANCH_FLOW_STYLES.cooling.dashed).toBe(true);
    expect(BRANCH_FLOW_STYLES.extra_chemical.dashed).toBe(true);
    expect(BRANCH_FLOW_STYLES.packaging_split.dashed).toBe(true);

    const layout = makeBaseLayout();
    layout.rooms[0].lineRole = "shared_upstream";
    layout.rooms[0].servedProducts = ["Dolo-650", "Paracetamol 500mg"];
    layout.rooms[1].isDivergencePoint = true;
    layout.rooms[1].thermalOrChemicalTag = "Divergence Point";
    const adapted = adaptToCanonicalLayout(JSON.parse(JSON.stringify(layout)) as unknown);
    expect(adapted.rooms[0].lineRole).toBe("shared_upstream");
    expect(adapted.rooms[0].servedProducts).toEqual(["Dolo-650", "Paracetamol 500mg"]);
    expect(adapted.rooms[1].isDivergencePoint).toBe(true);
  });
});
