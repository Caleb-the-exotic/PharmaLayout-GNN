import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { BRANCH_FLOW_STYLES, EQUIPMENT_LIBRARY, ISO_CLASSES, ISO_COLORS } from "../config/pharmaConfig";
import { useLayoutStore } from "../store/useLayoutStore";
import type {
  CanonicalLayout,
  Equipment,
  EquipmentCategory,
  Point2D,
  Room,
  WallSide,
} from "../types/layout";
import { formatArea, formatLength } from "../utils/coordinates";
import {
  clampEquipmentToRoom,
  computeRoomArea,
  deriveAdjacencyGraph,
  detectCrossFlowIntersections,
  findOverlappingRoomPairs,
  getDoorPlanGeometry,
  getLayoutBounds,
  rectsOverlap,
} from "../utils/geometry";

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

type DragState =
  | {
      kind: "pan";
      startClient: Point2D;
      startPan: Point2D;
    }
  | {
      kind: "move_room";
      roomIds: string[];
      startPlan: Point2D;
      initialSnapshot: CanonicalLayout;
    }
  | {
      kind: "resize_room";
      roomId: string;
      handle: ResizeHandle;
      startPlan: Point2D;
      initialRoom: Room;
      initialSnapshot: CanonicalLayout;
    }
  | {
      kind: "rotate_room";
      roomId: string;
      center: Point2D;
      initialSnapshot: CanonicalLayout;
    }
  | {
      kind: "move_equipment";
      eqId: string;
      startPlan: Point2D;
      initialEq: Equipment;
      initialSnapshot: CanonicalLayout;
    }
  | {
      kind: "resize_equipment";
      eqId: string;
      handle: ResizeHandle;
      startPlan: Point2D;
      initialEq: Equipment;
      initialSnapshot: CanonicalLayout;
    }
  | {
      kind: "rotate_equipment";
      eqId: string;
      center: Point2D;
      initialSnapshot: CanonicalLayout;
    };

function pressureToColor(pa: number): { fill: string; stroke: string } {
  if (pa >= 40) return { fill: "rgba(34, 211, 238, 0.28)", stroke: "#22d3ee" };
  if (pa >= 25) return { fill: "rgba(56, 189, 248, 0.24)", stroke: "#38bdf8" };
  if (pa >= 15) return { fill: "rgba(167, 139, 250, 0.22)", stroke: "#a78bfa" };
  if (pa >= 5) return { fill: "rgba(251, 191, 36, 0.18)", stroke: "#fbbf24" };
  return { fill: "rgba(148, 163, 184, 0.16)", stroke: "#94a3b8" };
}

export const Editor2D: React.FC = () => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const layout = useLayoutStore((s) => s.layout);
  const selection = useLayoutStore((s) => s.selection);
  const highlightedIds = useLayoutStore((s) => s.highlightedIds);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const pendingRoomType = useLayoutStore((s) => s.pendingRoomType);
  const displayUnit = useLayoutStore((s) => s.displayUnit);
  const gridSpacingM = useLayoutStore((s) => s.gridSpacingM);
  const snapToGrid = useLayoutStore((s) => s.snapToGrid);
  const showGrid = useLayoutStore((s) => s.showGrid);
  const showClearances = useLayoutStore((s) => s.showClearances);
  const showAdjacency = useLayoutStore((s) => s.showAdjacency);
  const flowFilter = useLayoutStore((s) => s.flowFilter);
  const zoningOverlay = useLayoutStore((s) => s.zoningOverlay);
  const zoom = useLayoutStore((s) => s.zoom2D);
  const pan = useLayoutStore((s) => s.pan2D);
  const fitTrigger2D = useLayoutStore((s) => s.fitTrigger2D);

  const setSelection = useLayoutStore((s) => s.setSelection);
  const setZoom = useLayoutStore((s) => s.setZoom2D);
  const setPan = useLayoutStore((s) => s.setPan2D);
  const setCursorMeters = useLayoutStore((s) => s.setCursorMeters);
  const addRoom = useLayoutStore((s) => s.addRoom);
  const addEquipment = useLayoutStore((s) => s.addEquipment);
  const addDoor = useLayoutStore((s) => s.addDoor);
  const addFlowRoute = useLayoutStore((s) => s.addFlowRoute);
  const previewLayoutEdit = useLayoutStore((s) => s.previewLayoutEdit);
  const commitSnapshot = useLayoutStore((s) => s.commitSnapshot);
  const toggleAllowRoomOverlap = useLayoutStore((s) => s.toggleAllowRoomOverlap);
  const clipboard = useLayoutStore((s) => s.clipboard);
  const copySelected = useLayoutStore((s) => s.copySelected);
  const cutSelected = useLayoutStore((s) => s.cutSelected);
  const pasteClipboard = useLayoutStore((s) => s.pasteClipboard);
  const duplicateSelected = useLayoutStore((s) => s.duplicateSelected);
  const deleteSelected = useLayoutStore((s) => s.deleteSelected);
  const rotateSelected = useLayoutStore((s) => s.rotateSelected);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);

  const [drag, setDrag] = useState<DragState | null>(null);
  const [measurePts, setMeasurePts] = useState<Point2D[]>([]);
  const [flowDraftPts, setFlowDraftPts] = useState<Point2D[]>([]);
  const [hoverPlan, setHoverPlan] = useState<Point2D | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    clientX: number;
    clientY: number;
    planPt: Point2D;
  } | null>(null);

  const snap = useCallback(
    (v: number) => {
      if (!snapToGrid) return Math.round(v * 100) / 100;
      const g = Math.max(0.1, gridSpacingM);
      return Math.round(v / g) * g;
    },
    [snapToGrid, gridSpacingM]
  );

  const clientToPlan = useCallback(
    (clientX: number, clientY: number): Point2D => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom]
  );

  const fitToScreen = useCallback(() => {
    if (!layout || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const bounds = getLayoutBounds(layout.rooms);
    const pad = 40;
    const availW = Math.max(200, rect.width - pad * 2);
    const availH = Math.max(200, rect.height - pad * 2);
    const nextZoom = Math.min(60, Math.max(8, Math.min(availW / bounds.width, availH / bounds.height)));
    const nextPanX = rect.width / 2 - (bounds.minX + bounds.width / 2) * nextZoom;
    const nextPanY = rect.height / 2 - (bounds.minY + bounds.height / 2) * nextZoom;
    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  }, [layout, setPan, setZoom]);

  useEffect(() => {
    fitToScreen();
  }, [fitTrigger2D, layout?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Finish flow drawing on Enter or Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTool === "draw_material_flow" || activeTool === "draw_personnel_flow") {
        if (e.key === "Enter" && flowDraftPts.length >= 2) {
          addFlowRoute({
            name: activeTool === "draw_material_flow" ? "Material Flow" : "Personnel Flow",
            type: activeTool === "draw_material_flow" ? "material" : "personnel",
            points: flowDraftPts,
            roomIds: [],
          });
          setFlowDraftPts([]);
        } else if (e.key === "Escape") {
          setFlowDraftPts([]);
        }
      } else if (activeTool === "measure" && e.key === "Escape") {
        setMeasurePts([]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTool, flowDraftPts, addFlowRoute]);

  const overlappingPairs = useMemo(
    () => (layout ? findOverlappingRoomPairs(layout.rooms) : []),
    [layout]
  );
  const overlappingRoomIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [a, b] of overlappingPairs) {
      ids.add(a.id);
      ids.add(b.id);
    }
    return ids;
  }, [overlappingPairs]);

  const adjacencyEdges = useMemo(
    () => (layout ? deriveAdjacencyGraph(layout.rooms, layout.doors, layout.connections) : []),
    [layout]
  );

  const crossFlowHits = useMemo(
    () => (layout ? detectCrossFlowIntersections(layout.flowRoutes) : []),
    [layout]
  );

  if (!layout) {
    return (
      <div className="flex-1 flex items-center justify-center text-slate-400 text-sm bg-cad-bg">
        No layout loaded.
      </div>
    );
  }

  const roomMap = new Map(layout.rooms.map((r) => [r.id, r]));

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.min(100, Math.max(6, zoom * factor));
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const planX = (mouseX - pan.x) / zoom;
    const planY = (mouseY - pan.y) / zoom;
    setZoom(nextZoom);
    setPan({
      x: mouseX - planX * nextZoom,
      y: mouseY - planY * nextZoom,
    });
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    // Middle click or Pan tool
    if (e.button === 1 || activeTool === "pan") {
      e.preventDefault();
      setDrag({
        kind: "pan",
        startClient: { x: e.clientX, y: e.clientY },
        startPan: { ...pan },
      });
      return;
    }

    const pt = clientToPlan(e.clientX, e.clientY);
    const snapped = { x: snap(pt.x), y: snap(pt.y) };

    if (activeTool === "add_room") {
      addRoom(pendingRoomType, snapped.x, snapped.y);
      return;
    }

    if (activeTool === "measure") {
      setMeasurePts((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
      return;
    }

    if (activeTool === "draw_material_flow" || activeTool === "draw_personnel_flow") {
      setFlowDraftPts((prev) => [...prev, snapped]);
      return;
    }

    if (e.target === svgRef.current) {
      setSelection(null);
    }
  };

  const handleSvgDoubleClick = () => {
    if (
      (activeTool === "draw_material_flow" || activeTool === "draw_personnel_flow") &&
      flowDraftPts.length >= 2
    ) {
      addFlowRoute({
        name: activeTool === "draw_material_flow" ? "Material Flow" : "Personnel Flow",
        type: activeTool === "draw_material_flow" ? "material" : "personnel",
        points: flowDraftPts,
        roomIds: [],
      });
      setFlowDraftPts([]);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = clientToPlan(e.clientX, e.clientY);
    setHoverPlan(pt);
    setCursorMeters(pt);

    if (!drag) return;

    if (drag.kind === "pan") {
      setPan({
        x: drag.startPan.x + (e.clientX - drag.startClient.x),
        y: drag.startPan.y + (e.clientY - drag.startClient.y),
      });
      return;
    }

    if (drag.kind === "move_room") {
      const dx = snap(pt.x - drag.startPlan.x);
      const dy = snap(pt.y - drag.startPlan.y);
      const idSet = new Set(drag.roomIds);
      previewLayoutEdit((draft) => {
        for (const r of draft.rooms) {
          if (!idSet.has(r.id)) continue;
          const orig = drag.initialSnapshot.rooms.find((ir) => ir.id === r.id);
          if (!orig) continue;
          r.x = orig.x + dx;
          r.y = orig.y + dy;
        }
        for (const eq of draft.equipment) {
          if (!idSet.has(eq.roomId)) continue;
          const origEq = drag.initialSnapshot.equipment.find((ie) => ie.id === eq.id);
          if (!origEq) continue;
          eq.x = origEq.x + dx;
          eq.y = origEq.y + dy;
        }
        return draft;
      });
      return;
    }

    if (drag.kind === "resize_room") {
      const dx = snap(pt.x - drag.startPlan.x);
      const dy = snap(pt.y - drag.startPlan.y);
      const orig = drag.initialRoom;
      let nextX = orig.x;
      let nextY = orig.y;
      let nextL = orig.length;
      let nextW = orig.width;
      const minSize = 1.5;

      if (drag.handle.includes("e")) nextL = Math.max(minSize, orig.length + dx);
      if (drag.handle.includes("s")) nextW = Math.max(minSize, orig.width + dy);
      if (drag.handle.includes("w")) {
        const clampedDx = Math.min(dx, orig.length - minSize);
        nextX = orig.x + clampedDx;
        nextL = orig.length - clampedDx;
      }
      if (drag.handle.includes("n")) {
        const clampedDy = Math.min(dy, orig.width - minSize);
        nextY = orig.y + clampedDy;
        nextW = orig.width - clampedDy;
      }

      previewLayoutEdit((draft) => {
        const r = draft.rooms.find((rm) => rm.id === drag.roomId);
        if (r) {
          r.x = nextX;
          r.y = nextY;
          r.length = nextL;
          r.width = nextW;
        }
        return draft;
      });
      return;
    }

    if (drag.kind === "rotate_room") {
      const angleRad = Math.atan2(pt.y - drag.center.y, pt.x - drag.center.x);
      let deg = (angleRad * 180) / Math.PI + 90;
      if (snapToGrid) deg = Math.round(deg / 15) * 15;
      previewLayoutEdit((draft) => {
        const r = draft.rooms.find((rm) => rm.id === drag.roomId);
        if (r) r.rotation = Math.round(deg);
        return draft;
      });
      return;
    }

    if (drag.kind === "move_equipment") {
      const dx = snap(pt.x - drag.startPlan.x);
      const dy = snap(pt.y - drag.startPlan.y);
      previewLayoutEdit((draft) => {
        const eq = draft.equipment.find((q) => q.id === drag.eqId);
        if (!eq) return draft;
        eq.x = drag.initialEq.x + dx;
        eq.y = drag.initialEq.y + dy;
        const room = draft.rooms.find((r) => r.id === eq.roomId);
        if (room && !eq.allowOutsideRoom) {
          const clamped = clampEquipmentToRoom(eq, room);
          eq.x = clamped.x;
          eq.y = clamped.y;
        }
        return draft;
      });
      return;
    }

    if (drag.kind === "resize_equipment") {
      const dx = snap(pt.x - drag.startPlan.x);
      const dy = snap(pt.y - drag.startPlan.y);
      const orig = drag.initialEq;
      const minSize = 0.5;
      previewLayoutEdit((draft) => {
        const eq = draft.equipment.find((q) => q.id === drag.eqId);
        if (!eq) return draft;
        if (drag.handle.includes("e")) eq.length = Math.max(minSize, orig.length + dx);
        if (drag.handle.includes("s")) eq.width = Math.max(minSize, orig.width + dy);
        return draft;
      });
      return;
    }

    if (drag.kind === "rotate_equipment") {
      const angleRad = Math.atan2(pt.y - drag.center.y, pt.x - drag.center.x);
      let deg = (angleRad * 180) / Math.PI + 90;
      if (snapToGrid) deg = Math.round(deg / 15) * 15;
      previewLayoutEdit((draft) => {
        const eq = draft.equipment.find((q) => q.id === drag.eqId);
        if (eq) eq.rotation = Math.round(deg);
        return draft;
      });
    }
  };

  const handleMouseUp = () => {
    if (!drag) return;
    if (drag.kind !== "pan") {
      const current = useLayoutStore.getState().layout;
      if (current) {
        // Check overlap prevention for rooms
        if (
          (drag.kind === "move_room" || drag.kind === "resize_room") &&
          !current.allowRoomOverlap
        ) {
          const movedIds =
            drag.kind === "move_room" ? new Set(drag.roomIds) : new Set([drag.roomId]);
          const hasOverlap = current.rooms.some(
            (r) =>
              movedIds.has(r.id) &&
              current.rooms.some((other) => other.id !== r.id && rectsOverlap(r, other))
          );
          if (hasOverlap) {
            // Revert to initialSnapshot to prevent unintended overlap
            previewLayoutEdit(() => drag.initialSnapshot);
            setDrag(null);
            return;
          }
        }
        commitSnapshot(drag.kind.replace("_", " "), drag.initialSnapshot, current);
      }
    }
    setDrag(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const category = e.dataTransfer.getData("application/x-pharma-equipment") as EquipmentCategory;
    if (!category || !EQUIPMENT_LIBRARY[category]) return;
    const pt = clientToPlan(e.clientX, e.clientY);
    const targetRoom =
      layout.rooms.find(
        (r) => pt.x >= r.x && pt.x <= r.x + r.length && pt.y >= r.y && pt.y <= r.y + r.width
      ) ?? layout.rooms[0];
    if (targetRoom) {
      const spec = EQUIPMENT_LIBRARY[category];
      addEquipment(
        category,
        targetRoom.id,
        snap(pt.x - spec.defaultLength / 2),
        snap(pt.y - spec.defaultWidth / 2)
      );
    }
  };

  const handleRoomClickForDoor = (room: Room, pt: Point2D) => {
    const distN = Math.abs(pt.y - room.y);
    const distS = Math.abs(pt.y - (room.y + room.width));
    const distW = Math.abs(pt.x - room.x);
    const distE = Math.abs(pt.x - (room.x + room.length));
    const minD = Math.min(distN, distS, distW, distE);
    let wall: WallSide = "south";
    let position = 0.5;
    if (minD === distN) {
      wall = "north";
      position = Math.min(0.95, Math.max(0.05, (pt.x - room.x) / room.length));
    } else if (minD === distS) {
      wall = "south";
      position = Math.min(0.95, Math.max(0.05, (pt.x - room.x) / room.length));
    } else if (minD === distW) {
      wall = "west";
      position = Math.min(0.95, Math.max(0.05, (pt.y - room.y) / room.width));
    } else {
      wall = "east";
      position = Math.min(0.95, Math.max(0.05, (pt.y - room.y) / room.width));
    }
    addDoor({
      roomId: room.id,
      connectedRoomId: null,
      wall,
      position: Math.round(position * 100) / 100,
      width: 1.2,
      swingDirection: "inward_right",
      doorType: "standard",
    });
  };

  const selectedRoomIds =
    selection?.kind === "room" ? new Set(selection.ids) : new Set<string>();
  const selectedEqIds =
    selection?.kind === "equipment" ? new Set(selection.ids) : new Set<string>();
  const selectedDoorIds =
    selection?.kind === "door" ? new Set(selection.ids) : new Set<string>();
  const selectedFlowIds =
    selection?.kind === "flow" ? new Set(selection.ids) : new Set<string>();

  const gridPatternId = "cad-grid-pattern";

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      onContextMenu={(e) => {
        e.preventDefault();
        const pt = clientToPlan(e.clientX, e.clientY);
        setContextMenu({ clientX: e.clientX, clientY: e.clientY, planPt: pt });
      }}
      onClick={() => {
        if (contextMenu) setContextMenu(null);
      }}
      className="relative flex-1 bg-[#FFFFFF] overflow-hidden"
    >
      {/* Top-left overlap warning & active tool hint */}
      <div className="absolute top-2.5 left-2.5 z-10 flex flex-col gap-1.5 pointer-events-none">
        {overlappingPairs.length > 0 && (
          <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs shadow-sm">
            <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
            <span>
              {overlappingPairs.length} room overlap(s) detected
              {layout.allowRoomOverlap ? " (allowed)" : ""}.
            </span>
            <button
              type="button"
              onClick={toggleAllowRoomOverlap}
              className="underline text-[11px] text-red-700 hover:text-red-900 ml-1 font-medium"
            >
              {layout.allowRoomOverlap ? "Disallow" : "Allow"}
            </button>
          </div>
        )}
        {(activeTool === "draw_material_flow" || activeTool === "draw_personnel_flow") && (
          <div className="px-2.5 py-1 rounded-lg bg-[#EAF4FF] border border-[#D5E9FA] text-xs text-[#142D50] shadow-sm">
            Click to add waypoints · Double-click or press Enter to finish · Esc to cancel
          </div>
        )}
        {activeTool === "measure" && (
          <div className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 shadow-sm">
            Click two points to measure distance · Esc to clear
          </div>
        )}
      </div>

      {/* Top-right Zoom/Fit controls */}
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 bg-[#FFFFFF]/95 border border-[#DCE6F0] rounded-lg p-1 shadow-sm">
        <button
          type="button"
          onClick={() => setZoom(zoom * 1.15)}
          title="Zoom In"
          aria-label="Zoom In"
          className="p-1 rounded hover:bg-[#F0F6FC] text-[#142D50]"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setZoom(zoom * 0.87)}
          title="Zoom Out"
          aria-label="Zoom Out"
          className="p-1 rounded hover:bg-[#F0F6FC] text-[#142D50]"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={fitToScreen}
          title="Fit to Screen"
          aria-label="Fit to Screen"
          className="p-1 rounded hover:bg-[#F0F6FC] text-[#142D50]"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Bottom-left ISO / Pressure Legend */}
      <div className="absolute bottom-2.5 left-2.5 z-10 bg-[#FFFFFF]/95 border border-[#DCE6F0] rounded-lg px-3 py-1.5 text-[10px] flex flex-wrap items-center gap-x-3 gap-y-1 shadow-sm">
        {zoningOverlay === "iso" ? (
          ISO_CLASSES.map((iso) => (
            <span key={iso} className="flex items-center gap-1.5 text-[#172B45] font-medium">
              <span
                className="w-2.5 h-2.5 rounded-sm border"
                style={{
                  backgroundColor: ISO_COLORS[iso].fill,
                  borderColor: ISO_COLORS[iso].stroke,
                }}
              />
              {iso}
            </span>
          ))
        ) : (
          <span className="text-[#172B45] font-medium">
            Pressure Overlay: <span className="text-cyan-700">≥40 Pa</span> ·{" "}
            <span className="text-[#2585D8]">25–39 Pa</span> ·{" "}
            <span className="text-violet-700">15–24 Pa</span> ·{" "}
            <span className="text-amber-700">5–14 Pa</span> ·{" "}
            <span className="text-slate-600">&lt;5 Pa</span>
          </span>
        )}
      </div>

      <svg
        ref={svgRef}
        className={`w-full h-full ${
          activeTool === "pan"
            ? "cursor-grab"
            : activeTool === "add_room" ||
              activeTool === "add_door" ||
              activeTool === "measure"
            ? "cursor-crosshair"
            : "cursor-default"
        }`}
        onWheel={handleWheel}
        onMouseDown={handleSvgMouseDown}
        onDoubleClick={handleSvgDoubleClick}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setCursorMeters(null);
          if (drag) handleMouseUp();
        }}
      >
        <defs>
          <pattern
            id={gridPatternId}
            width={gridSpacingM * zoom}
            height={gridSpacingM * zoom}
            patternUnits="userSpaceOnUse"
            x={pan.x}
            y={pan.y}
          >
            <path
              d={`M ${gridSpacingM * zoom} 0 L 0 0 0 ${gridSpacingM * zoom}`}
              fill="none"
              stroke="#E6EFF8"
              strokeWidth="1"
            />
          </pattern>
          <marker
            id="arrow-material"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
          </marker>
          <marker
            id="arrow-personnel"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#f472b6" />
          </marker>
        </defs>

        {showGrid && <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />}

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* 1. Rooms */}
          {layout.rooms.map((room) => {
            const isSelected = selectedRoomIds.has(room.id);
            const isCompHighlight = highlightedIds.rooms.includes(room.id);
            const isOverlap = overlappingRoomIds.has(room.id);
            const colorSpec =
              zoningOverlay === "iso"
                ? ISO_COLORS[room.isoClass]
                : pressureToColor(room.pressurePa);
            const cx = room.x + room.length / 2;
            const cy = room.y + room.width / 2;
            const area = computeRoomArea(room);

            return (
              <g
                key={room.id}
                transform={`rotate(${room.rotation} ${cx} ${cy})`}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  const pt = clientToPlan(e.clientX, e.clientY);
                  if (activeTool === "add_door") {
                    handleRoomClickForDoor(room, pt);
                    return;
                  }
                  if (activeTool !== "select") return;

                  let nextIds: string[];
                  if (e.shiftKey) {
                    const prev = selection?.kind === "room" ? selection.ids : [];
                    nextIds = prev.includes(room.id)
                      ? prev.filter((id) => id !== room.id)
                      : [...prev, room.id];
                  } else {
                    nextIds = selectedRoomIds.has(room.id) ? Array.from(selectedRoomIds) : [room.id];
                  }
                  setSelection({ kind: "room", ids: nextIds });
                  setDrag({
                    kind: "move_room",
                    roomIds: nextIds,
                    startPlan: pt,
                    initialSnapshot: JSON.parse(JSON.stringify(layout)) as CanonicalLayout,
                  });
                }}
              >
                <rect
                  x={room.x}
                  y={room.y}
                  width={room.length}
                  height={room.width}
                  fill={colorSpec.fill}
                  stroke={
                    isOverlap
                      ? "#ef4444"
                      : isCompHighlight
                      ? "#f59e0b"
                      : isSelected
                      ? "#142D50"
                      : colorSpec.stroke
                  }
                  strokeWidth={isSelected || isCompHighlight || isOverlap ? 2.5 / zoom : 1.5 / zoom}
                />

                {/* Room Metadata Label */}
                <text
                  x={cx}
                  y={cy - 0.55}
                  fontSize={Math.max(0.32, Math.min(0.65, room.length * 0.08))}
                  fontWeight="700"
                  fill="#142D50"
                  textAnchor="middle"
                  className="pointer-events-none"
                >
                  {room.name}
                </text>
                <text
                  x={cx}
                  y={cy + 0.05}
                  fontSize={Math.max(0.25, Math.min(0.45, room.length * 0.06))}
                  fill="#475569"
                  textAnchor="middle"
                  className="pointer-events-none font-mono"
                >
                  {formatLength(room.length, displayUnit, 1)} ×{" "}
                  {formatLength(room.width, displayUnit, 1)} ({formatArea(area, displayUnit, 1)})
                </text>
                <text
                  x={cx}
                  y={cy + 0.6}
                  fontSize={Math.max(0.24, Math.min(0.42, room.length * 0.055))}
                  fill="#1D416B"
                  fontWeight="600"
                  textAnchor="middle"
                  className="pointer-events-none font-mono"
                >
                  {room.isoClass} · {room.pressurePa} Pa · Cap {room.capacity}
                </text>

                {/* Branching / Multi-Product Badge & Divergence Hub Marker */}
                {room.servedProducts && room.servedProducts.length > 0 && (
                  <text
                    x={cx}
                    y={cy + 1.15}
                    fontSize={Math.max(0.2, Math.min(0.32, room.length * 0.045))}
                    fill={room.isDivergencePoint ? "#9333ea" : "#2563eb"}
                    fontWeight="700"
                    textAnchor="middle"
                    className="pointer-events-none font-sans"
                  >
                    {room.isDivergencePoint
                      ? "◆ DIVERGENCE HUB"
                      : room.servedProducts.length > 1
                      ? `[${room.servedProducts.slice(0, 2).join(" + ")}${room.servedProducts.length > 2 ? "…" : ""}]`
                      : `[${room.servedProducts[0]} Only]`}
                  </text>
                )}
                {room.thermalOrChemicalTag && !room.isDivergencePoint && (
                  <text
                    x={cx}
                    y={cy + 1.55}
                    fontSize={Math.max(0.18, Math.min(0.28, room.length * 0.04))}
                    fill={
                      room.thermalOrChemicalTag.toLowerCase().includes("heat")
                        ? "#d97706"
                        : room.thermalOrChemicalTag.toLowerCase().includes("cool")
                        ? "#0891b2"
                        : room.thermalOrChemicalTag.toLowerCase().includes("api")
                        ? "#7e22ce"
                        : "#059669"
                    }
                    fontWeight="600"
                    textAnchor="middle"
                    className="pointer-events-none font-sans"
                  >
                    {room.thermalOrChemicalTag}
                  </text>
                )}

                {/* Resize & Rotate Handles when single room selected */}
                {isSelected && selectedRoomIds.size === 1 && (
                  <>
                    {(
                      [
                        ["nw", room.x, room.y],
                        ["n", cx, room.y],
                        ["ne", room.x + room.length, room.y],
                        ["e", room.x + room.length, cy],
                        ["se", room.x + room.length, room.y + room.width],
                        ["s", cx, room.y + room.width],
                        ["sw", room.x, room.y + room.width],
                        ["w", room.x, cy],
                      ] as [ResizeHandle, number, number][]
                    ).map(([handle, hx, hy]) => (
                      <rect
                        key={handle}
                        x={hx - 4 / zoom}
                        y={hy - 4 / zoom}
                        width={8 / zoom}
                        height={8 / zoom}
                        fill="#2585D8"
                        stroke="#FFFFFF"
                        strokeWidth={1 / zoom}
                        className="cursor-pointer"
                        onMouseDown={(ev) => {
                          ev.stopPropagation();
                          setDrag({
                            kind: "resize_room",
                            roomId: room.id,
                            handle,
                            startPlan: clientToPlan(ev.clientX, ev.clientY),
                            initialRoom: { ...room },
                            initialSnapshot: JSON.parse(JSON.stringify(layout)) as CanonicalLayout,
                          });
                        }}
                      />
                    ))}
                    <line
                      x1={cx}
                      y1={room.y}
                      x2={cx}
                      y2={room.y - 18 / zoom}
                      stroke="#2585D8"
                      strokeWidth={1.2 / zoom}
                    />
                    <circle
                      cx={cx}
                      cy={room.y - 18 / zoom}
                      r={5 / zoom}
                      fill="#2585D8"
                      stroke="#FFFFFF"
                      strokeWidth={1 / zoom}
                      className="cursor-grab"
                      onMouseDown={(ev) => {
                        ev.stopPropagation();
                        setDrag({
                          kind: "rotate_room",
                          roomId: room.id,
                          center: { x: cx, y: cy },
                          initialSnapshot: JSON.parse(JSON.stringify(layout)) as CanonicalLayout,
                        });
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* 2. Adjacency Graph Overlay */}
          {showAdjacency &&
            adjacencyEdges.map((edge) => {
              if (edge.via === "shared_wall") return null;
              const ra = roomMap.get(edge.fromRoomId);
              const rb = roomMap.get(edge.toRoomId);
              if (!ra || !rb) return null;
              return (
                <line
                  key={`${edge.fromRoomId}-${edge.toRoomId}`}
                  x1={ra.x + ra.length / 2}
                  y1={ra.y + ra.width / 2}
                  x2={rb.x + rb.length / 2}
                  y2={rb.y + rb.width / 2}
                  stroke="#38bdf8"
                  strokeOpacity={0.35}
                  strokeWidth={1.5 / zoom}
                  strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                  className="pointer-events-none"
                />
              );
            })}

          {/* 3. Equipment + Separate Clearance Layers */}
          {layout.equipment.map((eq) => {
            const spec = EQUIPMENT_LIBRARY[eq.category];
            const isSelected = selectedEqIds.has(eq.id);
            const isCompHighlight = highlightedIds.equipment.includes(eq.id);
            const cx = eq.x + eq.length / 2;
            const cy = eq.y + eq.width / 2;

            return (
              <g
                key={eq.id}
                transform={`rotate(${eq.rotation} ${cx} ${cy})`}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  if (activeTool !== "select") return;
                  setSelection({ kind: "equipment", ids: [eq.id] });
                  setDrag({
                    kind: "move_equipment",
                    eqId: eq.id,
                    startPlan: clientToPlan(e.clientX, e.clientY),
                    initialEq: { ...eq },
                    initialSnapshot: JSON.parse(JSON.stringify(layout)) as CanonicalLayout,
                  });
                }}
              >
                {showClearances && (
                  <>
                    {/* Operator Clearance Layer */}
                    <rect
                      x={eq.x - eq.operatorClearance}
                      y={eq.y - eq.operatorClearance}
                      width={eq.length + eq.operatorClearance * 2}
                      height={eq.width + eq.operatorClearance * 2}
                      fill="rgba(56, 189, 248, 0.06)"
                      stroke="#38bdf8"
                      strokeOpacity={0.5}
                      strokeWidth={1 / zoom}
                      strokeDasharray={`${3 / zoom} ${2 / zoom}`}
                      className="pointer-events-none"
                    />
                    {/* Maintenance Clearance Layer */}
                    <rect
                      x={eq.x - eq.maintenanceClearance}
                      y={eq.y - eq.maintenanceClearance}
                      width={eq.length + eq.maintenanceClearance * 2}
                      height={eq.width + eq.maintenanceClearance * 2}
                      fill="rgba(251, 191, 36, 0.06)"
                      stroke="#fbbf24"
                      strokeOpacity={0.6}
                      strokeWidth={1 / zoom}
                      strokeDasharray={`${2 / zoom} ${2 / zoom}`}
                      className="pointer-events-none"
                    />
                  </>
                )}

                {/* Equipment Footprint */}
                {spec?.shape3D === "cylinder" ? (
                  <ellipse
                    cx={cx}
                    cy={cy}
                    rx={eq.length / 2}
                    ry={eq.width / 2}
                    fill={spec.color}
                    fillOpacity={0.65}
                    stroke={isCompHighlight ? "#f59e0b" : isSelected ? "#142D50" : "#1D416B"}
                    strokeWidth={isSelected ? 2.2 / zoom : 1 / zoom}
                  />
                ) : (
                  <rect
                    x={eq.x}
                    y={eq.y}
                    width={eq.length}
                    height={eq.width}
                    rx={0.12}
                    fill={spec?.color ?? "#2585D8"}
                    fillOpacity={0.65}
                    stroke={isCompHighlight ? "#f59e0b" : isSelected ? "#142D50" : "#1D416B"}
                    strokeWidth={isSelected ? 2.2 / zoom : 1 / zoom}
                  />
                )}

                <text
                  x={cx}
                  y={cy + 0.12}
                  fontSize={0.34}
                  fill="#142D50"
                  fontWeight="700"
                  textAnchor="middle"
                  className="pointer-events-none"
                >
                  {eq.name}
                </text>

                {isSelected && (
                  <>
                    {spec?.resizable && (
                      <rect
                        x={eq.x + eq.length - 3.5 / zoom}
                        y={eq.y + eq.width - 3.5 / zoom}
                        width={7 / zoom}
                        height={7 / zoom}
                        fill="#2585D8"
                        stroke="#FFFFFF"
                        strokeWidth={1 / zoom}
                        className="cursor-nwse-resize"
                        onMouseDown={(ev) => {
                          ev.stopPropagation();
                          setDrag({
                            kind: "resize_equipment",
                            eqId: eq.id,
                            handle: "se",
                            startPlan: clientToPlan(ev.clientX, ev.clientY),
                            initialEq: { ...eq },
                            initialSnapshot: JSON.parse(JSON.stringify(layout)) as CanonicalLayout,
                          });
                        }}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={eq.y - 12 / zoom}
                      r={4 / zoom}
                      fill="#2585D8"
                      stroke="#FFFFFF"
                      strokeWidth={1 / zoom}
                      className="cursor-grab"
                      onMouseDown={(ev) => {
                        ev.stopPropagation();
                        setDrag({
                          kind: "rotate_equipment",
                          eqId: eq.id,
                          center: { x: cx, y: cy },
                          initialSnapshot: JSON.parse(JSON.stringify(layout)) as CanonicalLayout,
                        });
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* 4. Doors */}
          {layout.doors.map((door) => {
            const room = roomMap.get(door.roomId);
            if (!room) return null;
            const g = getDoorPlanGeometry(door, room);
            const isSelected = selectedDoorIds.has(door.id);
            return (
              <g
                key={door.id}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setSelection({ kind: "door", ids: [door.id] });
                }}
                className="cursor-pointer"
              >
                <line
                  x1={g.x1}
                  y1={g.y1}
                  x2={g.x2}
                  y2={g.y2}
                  stroke={isSelected ? "#142D50" : door.doorType === "interlock" ? "#0284C7" : "#D97706"}
                  strokeWidth={4 / zoom}
                />
                <circle
                  cx={g.cx}
                  cy={g.cy}
                  r={door.width * 0.45}
                  fill="none"
                  stroke="#fbbf24"
                  strokeOpacity={0.4}
                  strokeWidth={1 / zoom}
                  strokeDasharray={`${2 / zoom} ${2 / zoom}`}
                />
              </g>
            );
          })}

          {/* 5. Flow Routes & Cross-Flow Intersections */}
          {layout.flowRoutes
            .filter((f) => flowFilter === "both" || f.type === flowFilter)
            .map((flow) => {
              if (flow.points.length < 2) return null;
              const isSelected = selectedFlowIds.has(flow.id);
              const isCompHighlight = highlightedIds.flows.includes(flow.id);
              const pts = flow.points.map((p) => `${p.x},${p.y}`).join(" ");
              const branchSpec = flow.branchStyle ? BRANCH_FLOW_STYLES[flow.branchStyle] : null;
              const color = branchSpec
                ? branchSpec.color
                : flow.type === "material"
                ? "#34d399"
                : "#f472b6";
              const isDashed = branchSpec ? branchSpec.dashed : flow.type === "personnel";
              return (
                <polyline
                  key={flow.id}
                  points={pts}
                  fill="none"
                  stroke={isCompHighlight ? "#f59e0b" : isSelected ? "#142D50" : color}
                  strokeWidth={(isSelected ? 3.8 : branchSpec ? 2.8 : 2.2) / zoom}
                  strokeDasharray={isDashed ? `${6 / zoom} ${4 / zoom}` : undefined}
                  markerEnd={`url(#arrow-${flow.type})`}
                  className="cursor-pointer"
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setSelection({ kind: "flow", ids: [flow.id] });
                  }}
                />
              );
            })}

          {flowFilter === "both" &&
            crossFlowHits.map((hit, idx) => (
              <g key={`cross-${idx}`} className="pointer-events-none">
                <circle
                  cx={hit.point.x}
                  cy={hit.point.y}
                  r={10 / zoom}
                  fill="rgba(239, 68, 68, 0.25)"
                  stroke="#ef4444"
                  strokeWidth={2 / zoom}
                />
                <text
                  x={hit.point.x}
                  y={hit.point.y - 14 / zoom}
                  fontSize={11 / zoom}
                  fill="#fca5a5"
                  textAnchor="middle"
                  fontWeight="bold"
                >
                  Cross-Flow!
                </text>
              </g>
            ))}

          {/* Draft Flow Polyline */}
          {flowDraftPts.length > 0 && (
            <polyline
              points={[...flowDraftPts, ...(hoverPlan ? [hoverPlan] : [])]
                .map((p) => `${p.x},${p.y}`)
                .join(" ")}
              fill="none"
              stroke={activeTool === "draw_material_flow" ? "#34d399" : "#f472b6"}
              strokeWidth={2 / zoom}
              strokeDasharray={`${4 / zoom} ${3 / zoom}`}
            />
          )}

          {/* Measurement Tool Overlay */}
          {measurePts.length > 0 && (
            <g className="pointer-events-none">
              {measurePts.map((p, idx) => (
                <circle key={idx} cx={p.x} cy={p.y} r={4 / zoom} fill="#fbbf24" />
              ))}
              {(measurePts.length === 2 || (measurePts.length === 1 && hoverPlan)) && (() => {
                const p1 = measurePts[0];
                const p2 = measurePts[1] ?? hoverPlan!;
                const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
                return (
                  <>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke="#fbbf24"
                      strokeWidth={2 / zoom}
                      strokeDasharray={`${4 / zoom} ${2 / zoom}`}
                    />
                    <text
                      x={(p1.x + p2.x) / 2}
                      y={(p1.y + p2.y) / 2 - 8 / zoom}
                      fontSize={12 / zoom}
                      fill="#fde68a"
                      textAnchor="middle"
                      fontWeight="bold"
                    >
                      {formatLength(dist, displayUnit, 2)}
                    </text>
                  </>
                );
              })()}
            </g>
          )}
        </g>
      </svg>

      {/* Right-Click CAD Context Menu */}
      {contextMenu && (
        <div
          style={{
            top: Math.min(window.innerHeight - 280, contextMenu.clientY),
            left: Math.min(window.innerWidth - 200, contextMenu.clientX),
          }}
          className="fixed z-50 w-48 rounded-lg bg-[#FFFFFF] border border-[#DCE6F0] shadow-xl py-1 text-xs text-[#172B45]"
          onClick={(e) => e.stopPropagation()}
        >
          {selection && selection.ids.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  cutSelected();
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC] flex items-center justify-between"
              >
                <span>Cut</span>
                <span className="text-[10px] text-[#64748B] font-mono">Ctrl+X</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  copySelected();
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC] flex items-center justify-between"
              >
                <span>Copy</span>
                <span className="text-[10px] text-[#64748B] font-mono">Ctrl+C</span>
              </button>
            </>
          )}

          <button
            type="button"
            disabled={!clipboard}
            onClick={() => {
              pasteClipboard(contextMenu.planPt.x, contextMenu.planPt.y);
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC] disabled:opacity-40 flex items-center justify-between"
          >
            <span>Paste Here</span>
            <span className="text-[10px] text-[#64748B] font-mono">Ctrl+V</span>
          </button>

          {selection && selection.ids.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  duplicateSelected();
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC]"
              >
                Duplicate
              </button>
              {(selection.kind === "room" || selection.kind === "equipment") && (
                <button
                  type="button"
                  onClick={() => {
                    rotateSelected(90);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC]"
                >
                  Rotate +90°
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  deleteSelected();
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-red-50 text-red-600 border-b border-[#DCE6F0]"
              >
                Delete
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              addRoom(pendingRoomType, snap(contextMenu.planPt.x), snap(contextMenu.planPt.y));
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-[#EAF4FF] text-[#142D50] font-medium"
          >
            Add {pendingRoomType} Here
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTool("add_door");
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC]"
          >
            Add Door Tool (D)
          </button>
          <button
            type="button"
            onClick={() => {
              fitToScreen();
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC] border-t border-[#DCE6F0]"
          >
            Fit Layout to Screen
          </button>
        </div>
      )}
    </div>
  );
};
