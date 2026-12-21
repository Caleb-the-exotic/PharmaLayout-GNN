import type {
  Connection,
  Door,
  Equipment,
  FlowRoute,
  Point2D,
  Room,
  WallSide,
} from "../types/layout";

export interface Rect {
  x: number;
  y: number;
  length: number;
  width: number;
  rotation: number;
}

export function computeRoomArea(room: Pick<Room, "length" | "width">): number {
  return Math.max(0, room.length * room.width);
}

export function computeTotalArea(rooms: Room[]): number {
  return rooms.reduce((sum, r) => sum + computeRoomArea(r), 0);
}

/**
 * Returns the axis-aligned bounding box (AABB) of a potentially rotated rectangle
 * rotated around its center.
 */
export function getRotatedAABB(rect: Rect): { minX: number; minY: number; maxX: number; maxY: number } {
  const cx = rect.x + rect.length / 2;
  const cy = rect.y + rect.width / 2;
  const rad = (rect.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const halfW = (rect.length * cos + rect.width * sin) / 2;
  const halfH = (rect.length * sin + rect.width * cos) / 2;
  return {
    minX: cx - halfW,
    minY: cy - halfH,
    maxX: cx + halfW,
    maxY: cy + halfH,
  };
}

export function rectsOverlap(a: Rect, b: Rect, epsilon = 1e-3): boolean {
  const ba = getRotatedAABB(a);
  const bb = getRotatedAABB(b);
  return (
    ba.minX < bb.maxX - epsilon &&
    ba.maxX > bb.minX + epsilon &&
    ba.minY < bb.maxY - epsilon &&
    ba.maxY > bb.minY + epsilon
  );
}

export function findOverlappingRoomPairs(rooms: Room[]): [Room, Room][] {
  const pairs: [Room, Room][] = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      if (rectsOverlap(rooms[i], rooms[j])) {
        pairs.push([rooms[i], rooms[j]]);
      }
    }
  }
  return pairs;
}

export function isEquipmentInsideRoom(eq: Equipment, room: Room, margin = 0): boolean {
  const eqBox = getRotatedAABB({
    x: eq.x - margin,
    y: eq.y - margin,
    length: eq.length + margin * 2,
    width: eq.width + margin * 2,
    rotation: eq.rotation,
  });
  const roomBox = getRotatedAABB(room);
  return (
    eqBox.minX >= roomBox.minX - 1e-3 &&
    eqBox.maxX <= roomBox.maxX + 1e-3 &&
    eqBox.minY >= roomBox.minY - 1e-3 &&
    eqBox.maxY <= roomBox.maxY + 1e-3
  );
}

export function clampEquipmentToRoom(eq: Equipment, room: Room): { x: number; y: number } {
  const maxX = Math.max(room.x, room.x + room.length - eq.length);
  const maxY = Math.max(room.y, room.y + room.width - eq.width);
  return {
    x: Math.min(Math.max(eq.x, room.x), maxX),
    y: Math.min(Math.max(eq.y, room.y), maxY),
  };
}

export function areRoomsAdjacent(a: Room, b: Room, tolerance = 0.25): boolean {
  const ba = getRotatedAABB(a);
  const bb = getRotatedAABB(b);

  const overlapX = Math.min(ba.maxX, bb.maxX) - Math.max(ba.minX, bb.minX);
  const overlapY = Math.min(ba.maxY, bb.maxY) - Math.max(ba.minY, bb.minY);

  const touchVertical =
    (Math.abs(ba.maxX - bb.minX) <= tolerance || Math.abs(bb.maxX - ba.minX) <= tolerance) &&
    overlapY > 0.3;

  const touchHorizontal =
    (Math.abs(ba.maxY - bb.minY) <= tolerance || Math.abs(bb.maxY - ba.minY) <= tolerance) &&
    overlapX > 0.3;

  return touchVertical || touchHorizontal;
}

export interface AdjacencyEdge {
  fromRoomId: string;
  toRoomId: string;
  via: "door" | "connection" | "shared_wall";
}

/**
 * Derives the facility adjacency graph purely from rooms, doors, and connections.
 */
export function deriveAdjacencyGraph(
  rooms: Room[],
  doors: Door[],
  connections: Connection[]
): AdjacencyEdge[] {
  const edgeMap = new Map<string, AdjacencyEdge>();
  const addEdge = (a: string, b: string, via: AdjacencyEdge["via"]) => {
    if (!a || !b || a === b) return;
    const key = a < b ? `${a}::${b}` : `${b}::${a}`;
    const existing = edgeMap.get(key);
    if (!existing || via === "door") {
      edgeMap.set(key, { fromRoomId: a, toRoomId: b, via });
    }
  };

  for (const door of doors) {
    if (door.connectedRoomId) {
      addEdge(door.roomId, door.connectedRoomId, "door");
    }
  }

  for (const conn of connections) {
    addEdge(conn.fromRoomId, conn.toRoomId, "connection");
  }

  // Also detect physical shared-wall adjacency if not already linked
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      if (areRoomsAdjacent(rooms[i], rooms[j])) {
        const key =
          rooms[i].id < rooms[j].id
            ? `${rooms[i].id}::${rooms[j].id}`
            : `${rooms[j].id}::${rooms[i].id}`;
        if (!edgeMap.has(key)) {
          addEdge(rooms[i].id, rooms[j].id, "shared_wall");
        }
      }
    }
  }

  return Array.from(edgeMap.values());
}

export function getDoorPlanGeometry(
  door: Door,
  room: Room
): { x1: number; y1: number; x2: number; y2: number; cx: number; cy: number; wall: WallSide } {
  const pos = Math.min(1, Math.max(0, door.position));
  const halfW = door.width / 2;

  if (door.wall === "north") {
    const cx = room.x + halfW + pos * Math.max(0, room.length - door.width);
    const cy = room.y;
    return { x1: cx - halfW, y1: cy, x2: cx + halfW, y2: cy, cx, cy, wall: "north" };
  }
  if (door.wall === "south") {
    const cx = room.x + halfW + pos * Math.max(0, room.length - door.width);
    const cy = room.y + room.width;
    return { x1: cx - halfW, y1: cy, x2: cx + halfW, y2: cy, cx, cy, wall: "south" };
  }
  if (door.wall === "west") {
    const cx = room.x;
    const cy = room.y + halfW + pos * Math.max(0, room.width - door.width);
    return { x1: cx, y1: cy - halfW, x2: cx, y2: cy + halfW, cx, cy, wall: "west" };
  }
  const cx = room.x + room.length;
  const cy = room.y + halfW + pos * Math.max(0, room.width - door.width);
  return { x1: cx, y1: cy - halfW, x2: cx, y2: cy + halfW, cx, cy, wall: "east" };
}

/**
 * Segment-segment intersection test for cross-flow detection.
 */
export function segmentsIntersect(p1: Point2D, p2: Point2D, q1: Point2D, q2: Point2D): Point2D | null {
  const rX = p2.x - p1.x;
  const rY = p2.y - p1.y;
  const sX = q2.x - q1.x;
  const sY = q2.y - q1.y;

  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;

  const uNum = (q1.x - p1.x) * rY - (q1.y - p1.y) * rX;
  const tNum = (q1.x - p1.x) * sY - (q1.y - p1.y) * sX;

  const t = tNum / denom;
  const u = uNum / denom;

  if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
    return {
      x: p1.x + t * rX,
      y: p1.y + t * rY,
    };
  }
  return null;
}

export interface CrossFlowIntersection {
  materialFlowId: string;
  personnelFlowId: string;
  point: Point2D;
}

export function detectCrossFlowIntersections(flowRoutes: FlowRoute[]): CrossFlowIntersection[] {
  const materialFlows = flowRoutes.filter((f) => f.type === "material");
  const personnelFlows = flowRoutes.filter((f) => f.type === "personnel");
  const intersections: CrossFlowIntersection[] = [];

  for (const mf of materialFlows) {
    for (const pf of personnelFlows) {
      for (let i = 0; i < mf.points.length - 1; i++) {
        for (let j = 0; j < pf.points.length - 1; j++) {
          const hit = segmentsIntersect(mf.points[i], mf.points[i + 1], pf.points[j], pf.points[j + 1]);
          if (hit) {
            intersections.push({
              materialFlowId: mf.id,
              personnelFlowId: pf.id,
              point: hit,
            });
          }
        }
      }
    }
  }
  return intersections;
}

export function getLayoutBounds(rooms: Room[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  if (rooms.length === 0) {
    return { minX: 0, minY: 0, maxX: 30, maxY: 20, width: 30, height: 20 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rooms) {
    const b = getRotatedAABB(r);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}
