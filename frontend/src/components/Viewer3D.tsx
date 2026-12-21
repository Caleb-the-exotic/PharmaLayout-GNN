import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, Line, OrbitControls } from "@react-three/drei";
import {
  ChevronDown,
  Expand,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
} from "lucide-react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { EQUIPMENT_LIBRARY, ISO_COLORS } from "../config/pharmaConfig";
import { useLayoutStore } from "../store/useLayoutStore";
import type {
  CameraPreset3D,
  Door,
  Equipment,
  FlowRoute,
  Room,
  Viewer3DSettings,
  ViewMode3D,
} from "../types/layout";
import {
  formatLength,
  planRectCenterToWorld3D,
  planRotationDegToWorldRadY,
  planToWorld3D,
} from "../utils/coordinates";
import { getLayoutBounds } from "../utils/geometry";

const VIEW_MODE_LABELS: Record<ViewMode3D, string> = {
  full: "Full Facility",
  single_room: "Single Room",
  exploded: "Exploded View",
  transparent_walls: "X-Ray",
  cutaway: "Cutaway",
  equipment_only: "Equipment Only",
  pressure: "Pressure Visualization",
};

function pressureHex(pa: number): string {
  if (pa >= 40) return "#0284C7";
  if (pa >= 25) return "#2585D8";
  if (pa >= 15) return "#6366F1";
  if (pa >= 5) return "#D97706";
  return "#64748B";
}

interface RoomMeshProps {
  room: Room;
  doors: Door[];
  viewMode: ViewMode3D;
  settings: Viewer3DSettings;
  isSelected: boolean;
  isHovered: boolean;
  isHighlighted: boolean;
  explodeOffset: number;
  onSelect: (id: string) => void;
  onFocus: (target: [number, number, number], span: number) => void;
  onHover: (id: string | null) => void;
}

const RoomMesh = memo<RoomMeshProps>(
  ({
    room,
    doors,
    viewMode,
    settings,
    isSelected,
    isHovered,
    isHighlighted,
    explodeOffset,
    onSelect,
    onFocus,
    onHover,
  }) => {
    const [cx, , cz] = planRectCenterToWorld3D(room.x, room.y, room.length, room.width, 0);
    const rotY = planRotationDegToWorldRadY(room.rotation);
    const isCorridor = room.type === "Clean Corridor";
    const isAirlock = room.type === "PAL" || room.type === "MAL";
    const baseColor =
      viewMode === "pressure" ? pressureHex(room.pressurePa) : ISO_COLORS[room.isoClass].hex3d;
    const wallHeight = viewMode === "cutaway" ? Math.min(1.25, room.height * 0.4) : room.height;
    const wallOpacity =
      viewMode === "transparent_walls" ? 0.16 : viewMode === "exploded" ? 0.5 : 0.65;
    const wallThickness = 0.14;

    if (viewMode === "equipment_only") {
      return null;
    }

    const roomDoors = settings.showDoors ? doors.filter((d) => d.roomId === room.id) : [];
    const activeBorder = isHighlighted
      ? "#D97706"
      : isSelected
      ? "#142D50"
      : isHovered
      ? "#2585D8"
      : "#1D416B";

    return (
      <group
        position={[cx, explodeOffset, cz]}
        rotation={[0, rotY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(room.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onSelect(room.id);
          onFocus([cx, wallHeight * 0.4, cz], Math.max(room.length, room.width));
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(room.id);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHover(null);
        }}
      >
        {/* Architectural Floor Slab */}
        <mesh position={[0, 0.02, 0]} receiveShadow>
          <boxGeometry args={[room.length, 0.04, room.width]} />
          <meshStandardMaterial
            color={isCorridor ? "#D5E9FA" : baseColor}
            roughness={0.75}
            metalness={0.05}
            transparent
            opacity={isSelected ? 0.62 : isHovered ? 0.52 : isCorridor ? 0.7 : 0.35}
          />
        </mesh>

        {/* Crisp Room Boundary Outline */}
        {(settings.showRoomBoundaries || isSelected || isHovered || isHighlighted) && (
          <Line
            points={[
              [-room.length / 2, 0.05, -room.width / 2],
              [room.length / 2, 0.05, -room.width / 2],
              [room.length / 2, 0.05, room.width / 2],
              [-room.length / 2, 0.05, room.width / 2],
              [-room.length / 2, 0.05, -room.width / 2],
            ]}
            color={activeBorder}
            lineWidth={isSelected || isHighlighted ? 2.5 : 1.1}
          />
        )}

        {/* Airlock Highlight Ring */}
        {settings.showAirlocks && isAirlock && (
          <Line
            points={[
              [-room.length / 2 + 0.25, wallHeight + 0.04, -room.width / 2 + 0.25],
              [room.length / 2 - 0.25, wallHeight + 0.04, -room.width / 2 + 0.25],
              [room.length / 2 - 0.25, wallHeight + 0.04, room.width / 2 - 0.25],
              [-room.length / 2 + 0.25, wallHeight + 0.04, room.width / 2 - 0.25],
              [-room.length / 2 + 0.25, wallHeight + 0.04, -room.width / 2 + 0.25],
            ]}
            color="#0D9488"
            lineWidth={1.6}
          />
        )}

        {/* North, South, West, East Walls */}
        <mesh position={[0, wallHeight / 2, -room.width / 2 + wallThickness / 2]} castShadow receiveShadow>
          <boxGeometry args={[room.length, wallHeight, wallThickness]} />
          <meshStandardMaterial color={baseColor} roughness={0.55} metalness={0.05} transparent opacity={wallOpacity} />
        </mesh>
        <mesh position={[0, wallHeight / 2, room.width / 2 - wallThickness / 2]} castShadow receiveShadow>
          <boxGeometry args={[room.length, wallHeight, wallThickness]} />
          <meshStandardMaterial color={baseColor} roughness={0.55} metalness={0.05} transparent opacity={wallOpacity} />
        </mesh>
        <mesh position={[-room.length / 2 + wallThickness / 2, wallHeight / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[wallThickness, wallHeight, room.width]} />
          <meshStandardMaterial color={baseColor} roughness={0.55} metalness={0.05} transparent opacity={wallOpacity} />
        </mesh>
        <mesh position={[room.length / 2 - wallThickness / 2, wallHeight / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[wallThickness, wallHeight, room.width]} />
          <meshStandardMaterial color={baseColor} roughness={0.55} metalness={0.05} transparent opacity={wallOpacity} />
        </mesh>

        {/* Doors */}
        {roomDoors.map((d) => {
          const doorH = Math.min(2.1, wallHeight);
          let dx = 0;
          let dz = 0;
          let dw = d.width;
          let dl = wallThickness + 0.07;
          if (d.wall === "north" || d.wall === "south") {
            dx = -room.length / 2 + d.width / 2 + d.position * Math.max(0, room.length - d.width);
            dz = d.wall === "north" ? -room.width / 2 + wallThickness / 2 : room.width / 2 - wallThickness / 2;
          } else {
            dz = -room.width / 2 + d.width / 2 + d.position * Math.max(0, room.width - d.width);
            dx = d.wall === "west" ? -room.length / 2 + wallThickness / 2 : room.length / 2 - wallThickness / 2;
            dw = wallThickness + 0.07;
            dl = d.width;
          }
          return (
            <mesh key={d.id} position={[dx, doorH / 2, dz]}>
              <boxGeometry args={[dw, doorH, dl]} />
              <meshStandardMaterial
                color={d.doorType === "interlock" ? "#0284C7" : "#D97706"}
                roughness={0.4}
                metalness={0.15}
                transparent
                opacity={0.92}
              />
            </mesh>
          );
        })}

        {/* Divergence Hub 3D Marker */}
        {room.isDivergencePoint && (
          <mesh position={[0, wallHeight + 0.15, 0]}>
            <octahedronGeometry args={[0.35, 0]} />
            <meshStandardMaterial color="#9333ea" emissive="#9333ea" emissiveIntensity={0.35} />
          </mesh>
        )}

        {/* Floating Room Label */}
        {settings.showRoomLabels && (
          <Html position={[0, wallHeight + 0.4, 0]} center distanceFactor={32} zIndexRange={[5, 0]}>
            <div
              className={`px-2 py-0.5 rounded-md border text-[10px] whitespace-nowrap pointer-events-none shadow-sm transition ${
                isSelected
                  ? "bg-[#142D50] border-[#142D50] text-white"
                  : room.isDivergencePoint
                  ? "bg-purple-50 border-purple-400 text-purple-900"
                  : "bg-[#FFFFFF]/95 border-[#DCE6F0] text-[#172B45]"
              }`}
            >
              <span className="font-semibold">
                {room.isDivergencePoint ? "◆ " : ""}
                {room.name}
              </span>{" "}
              <span className={isSelected ? "text-[#36C5E8] font-mono" : "text-[#2585D8] font-mono"}>
                {room.isoClass}
              </span>{" "}
              <span className={isSelected ? "text-slate-300 font-mono" : "text-[#64748B] font-mono"}>
                {room.pressurePa}Pa
              </span>
              {room.servedProducts && room.servedProducts.length > 0 && (
                <span className={isSelected ? "text-sky-200 ml-1" : "text-[#2563eb] ml-1"}>
                  [{room.servedProducts.length > 1 ? room.servedProducts.slice(0, 2).join("+") : room.servedProducts[0]}]
                </span>
              )}
              {settings.showDimensions && (
                <span className={isSelected ? "text-slate-300 font-mono ml-1" : "text-[#64748B] font-mono ml-1"}>
                  · {room.length.toFixed(1)}×{room.width.toFixed(1)}m
                </span>
              )}
            </div>
          </Html>
        )}
      </group>
    );
  }
);

interface EquipmentMeshProps {
  eq: Equipment;
  settings: Viewer3DSettings;
  isSelected: boolean;
  isHovered: boolean;
  isHighlighted: boolean;
  onSelect: (id: string) => void;
  onFocus: (target: [number, number, number], span: number) => void;
  onHover: (id: string | null) => void;
}

const EquipmentMesh = memo<EquipmentMeshProps>(
  ({ eq, settings, isSelected, isHovered, isHighlighted, onSelect, onFocus, onHover }) => {
    const spec = EQUIPMENT_LIBRARY[eq.category];
    const [cx, , cz] = planRectCenterToWorld3D(eq.x, eq.y, eq.length, eq.width, 0);
    const rotY = planRotationDegToWorldRadY(eq.rotation);
    const color = isHighlighted
      ? "#D97706"
      : isSelected
      ? "#142D50"
      : isHovered
      ? "#2585D8"
      : spec?.color ?? "#2585D8";

    return (
      <group
        position={[cx, 0, cz]}
        rotation={[0, rotY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(eq.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onSelect(eq.id);
          onFocus([cx, eq.height / 2, cz], Math.max(eq.length, eq.width, 4));
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(eq.id);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHover(null);
        }}
      >
        {spec?.shape3D === "cylinder" ? (
          <mesh position={[0, eq.height / 2, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[eq.length / 2, eq.length / 2, eq.height, 28]} />
            <meshStandardMaterial color={color} metalness={0.35} roughness={0.4} />
          </mesh>
        ) : (
          <mesh position={[0, eq.height / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[eq.length, eq.height, eq.width]} />
            <meshStandardMaterial color={color} metalness={0.25} roughness={0.45} />
          </mesh>
        )}

        {settings.showClearances && (
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry
              args={[
                eq.length + eq.maintenanceClearance * 2,
                0.02,
                eq.width + eq.maintenanceClearance * 2,
              ]}
            />
            <meshBasicMaterial color="#D97706" transparent opacity={0.35} wireframe />
          </mesh>
        )}

        {settings.showEquipmentLabels && (isSelected || isHovered) && (
          <Html position={[0, eq.height + 0.35, 0]} center distanceFactor={24} zIndexRange={[5, 0]}>
            <div className="px-2 py-0.5 rounded bg-[#142D50] border border-[#2585D8] text-[10px] text-white whitespace-nowrap pointer-events-none shadow">
              {eq.name}
            </div>
          </Html>
        )}
      </group>
    );
  }
);

interface CameraRigProps {
  center: [number, number, number];
  span: number;
  preset: CameraPreset3D;
  trigger: number;
  focusTarget: { pos: [number, number, number]; span: number; id: number } | null;
}

const CameraRig: React.FC<CameraRigProps> = ({ center, span, preset, trigger, focusTarget }) => {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const desiredPos = useRef(new THREE.Vector3());
  const desiredTarget = useRef(new THREE.Vector3());
  const animating = useRef(false);

  useEffect(() => {
    const dist = Math.max(18, span * 1.15);
    const [cx, cy, cz] = center;
    desiredTarget.current.set(cx, cy, cz);

    if (preset === "top") {
      desiredPos.current.set(cx, dist * 1.25, cz + 0.05);
    } else if (preset === "front") {
      desiredPos.current.set(cx, dist * 0.25, cz + dist);
    } else if (preset === "side") {
      desiredPos.current.set(cx + dist, dist * 0.25, cz);
    } else {
      desiredPos.current.set(cx + dist * 0.72, dist * 0.65, cz + dist * 0.72);
    }
    animating.current = true;
  }, [preset, trigger, center, span]);

  useEffect(() => {
    if (!focusTarget) return;
    const [fx, fy, fz] = focusTarget.pos;
    const dist = Math.max(8, focusTarget.span * 1.8);
    desiredTarget.current.set(fx, fy, fz);
    desiredPos.current.set(fx + dist * 0.65, fy + dist * 0.6, fz + dist * 0.65);
    animating.current = true;
  }, [focusTarget]);

  useFrame((_, delta) => {
    if (!animating.current || !controlsRef.current) return;
    const alpha = Math.min(1, delta * 7);
    camera.position.lerp(desiredPos.current, alpha);
    controlsRef.current.target.lerp(desiredTarget.current, alpha);
    controlsRef.current.update();
    if (
      camera.position.distanceTo(desiredPos.current) < 0.08 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.08
    ) {
      animating.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={5}
      maxDistance={Math.max(45, span * 2.2)}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => {
        animating.current = false;
      }}
    />
  );
};

interface Viewer3DProps {
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export const Viewer3D: React.FC<Viewer3DProps> = ({
  isFullscreen = false,
  onToggleFullscreen,
}) => {
  const layout = useLayoutStore((s) => s.layout);
  const selection = useLayoutStore((s) => s.selection);
  const highlightedIds = useLayoutStore((s) => s.highlightedIds);
  const viewMode3D = useLayoutStore((s) => s.viewMode3D);
  const settings = useLayoutStore((s) => s.viewer3DSettings);
  const cameraPreset3D = useLayoutStore((s) => s.cameraPreset3D);
  const cameraTrigger = useLayoutStore((s) => s.cameraTrigger);
  const flowFilter = useLayoutStore((s) => s.flowFilter);
  const displayUnit = useLayoutStore((s) => s.displayUnit);

  const setViewMode3D = useLayoutStore((s) => s.setViewMode3D);
  const updateViewer3DSettings = useLayoutStore((s) => s.updateViewer3DSettings);
  const triggerCameraPreset3D = useLayoutStore((s) => s.triggerCameraPreset3D);
  const setSelection = useLayoutStore((s) => s.setSelection);

  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    pos: [number, number, number];
    span: number;
    id: number;
  } | null>(null);

  const bounds = useMemo(() => getLayoutBounds(layout?.rooms ?? []), [layout?.rooms]);
  const center = useMemo<[number, number, number]>(
    () => [bounds.minX + bounds.width / 2, 1.0, bounds.minY + bounds.height / 2],
    [bounds]
  );
  const span = Math.max(bounds.width, bounds.height);

  if (!layout) {
    return (
      <div className="flex-1 flex items-center justify-center text-[#64748B] text-sm bg-[#EBF1F8]">
        No layout loaded.
      </div>
    );
  }

  const singleRoomId =
    viewMode3D === "single_room" && selection?.kind === "room" && selection.ids[0]
      ? selection.ids[0]
      : null;

  const visibleRooms = singleRoomId
    ? layout.rooms.filter((r) => r.id === singleRoomId)
    : layout.rooms;

  const visibleEquipment = singleRoomId
    ? layout.equipment.filter((e) => e.roomId === singleRoomId)
    : layout.equipment;

  const visibleFlows: FlowRoute[] =
    !settings.showFlows || flowFilter === "none"
      ? []
      : layout.flowRoutes.filter((f) => flowFilter === "both" || f.type === flowFilter);

  const selectedRoom =
    selection?.kind === "room"
      ? layout.rooms.find((r) => r.id === selection.ids[0])
      : null;

  const handleFocus = (pos: [number, number, number], targetSpan: number) => {
    setFocusTarget({ pos, span: targetSpan, id: Date.now() });
  };

  return (
    <div className="relative isolate z-0 flex-1 bg-[#EBF1F8] overflow-hidden">
      {/* Group 2: Display Menu (Top-Left Floating Pill) */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setModeMenuOpen((v) => !v);
              setSettingsOpen(false);
            }}
            title="Select 3D Display Mode"
            aria-label="Select 3D visualization mode"
            className="px-3 py-1.5 rounded-lg bg-[#FFFFFF]/95 backdrop-blur-md border border-[#DCE6F0] hover:border-[#2585D8] text-xs text-[#172B45] flex items-center gap-2 shadow-sm transition"
          >
            <span className="w-2 h-2 rounded-full bg-[#2585D8]" />
            <span className="font-semibold text-[#142D50]">3D Model</span>
            <span className="text-[#DCE6F0]">|</span>
            <span className="font-medium text-[#2585D8]">{VIEW_MODE_LABELS[viewMode3D]}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
          </button>

          {modeMenuOpen && (
            <div className="absolute left-0 mt-1.5 w-52 rounded-lg bg-[#FFFFFF] border border-[#DCE6F0] shadow-xl py-1 z-30">
              {(Object.keys(VIEW_MODE_LABELS) as ViewMode3D[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setViewMode3D(mode);
                    setModeMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-xs transition flex items-center justify-between ${
                    viewMode3D === mode
                      ? "bg-[#EAF4FF] text-[#2585D8] font-semibold"
                      : "text-[#172B45] hover:bg-[#F0F6FC]"
                  }`}
                >
                  {VIEW_MODE_LABELS[mode]}
                  {mode === "single_room" && !selectedRoom && (
                    <span className="text-[10px] text-[#64748B]">Select room</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Group 3: Viewport Settings (Top-Right Floating Controls) */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setSettingsOpen((v) => !v);
              setModeMenuOpen(false);
            }}
            title="Viewport Display Settings"
            aria-label="Viewport display settings"
            className={`px-2.5 py-1.5 rounded-lg backdrop-blur-md border text-xs flex items-center gap-1.5 shadow-sm transition ${
              settingsOpen
                ? "bg-[#EAF4FF] border-[#2585D8] text-[#2585D8] font-semibold"
                : "bg-[#FFFFFF]/95 border-[#DCE6F0] text-[#142D50] hover:bg-[#F0F6FC]"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#2585D8]" />
            <span className="hidden sm:inline">Display</span>
          </button>

          {settingsOpen && (
            <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-[#FFFFFF] border border-[#DCE6F0] shadow-xl p-3 z-30 space-y-2 text-xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#142D50] pb-1.5 border-b border-[#DCE6F0]">
                Viewport Settings
              </div>
              {(
                [
                  ["showGrid", "Perspective Grid"],
                  ["showRoomLabels", "Room Labels"],
                  ["showEquipmentLabels", "Equipment Labels (on hover)"],
                  ["showRoomBoundaries", "Room Boundaries"],
                  ["showDimensions", "Dimensions"],
                  ["showDoors", "Doors"],
                  ["showClearances", "Clearances"],
                  ["showFlows", "Flow Arrows"],
                  ["showAirlocks", "Airlock Highlights"],
                ] as [keyof Viewer3DSettings, string][]
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between cursor-pointer py-0.5">
                  <span className="text-[#172B45]">{label}</span>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) => updateViewer3DSettings({ [key]: e.target.checked })}
                    className="rounded border-[#DCE6F0] accent-[#2585D8]"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setFocusTarget(null);
            triggerCameraPreset3D("fit");
          }}
          title="Fit Entire Facility to View"
          aria-label="Fit entire facility to view"
          className="p-1.5 rounded-lg bg-[#FFFFFF]/95 backdrop-blur-md border border-[#DCE6F0] hover:bg-[#F0F6FC] text-[#142D50] shadow-sm transition"
        >
          <Expand className="w-3.5 h-3.5" />
        </button>

        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? "Exit Fullscreen 3D" : "Fullscreen 3D"}
            aria-label={isFullscreen ? "Exit Fullscreen 3D" : "Fullscreen 3D"}
            className="p-1.5 rounded-lg bg-[#FFFFFF]/95 backdrop-blur-md border border-[#DCE6F0] hover:bg-[#F0F6FC] text-[#142D50] shadow-sm transition"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5 text-[#2585D8]" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Group 1: Primary View Controls (Bottom-Center Floating Bar) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
        <div className="flex items-center gap-0.5 bg-[#FFFFFF]/95 backdrop-blur-md border border-[#DCE6F0] rounded-lg p-1 shadow-md text-[11px]">
          {(
            [
              ["isometric", "Iso"],
              ["top", "Top"],
              ["front", "Front"],
              ["side", "Side"],
              ["fit", "Fit"],
            ] as [CameraPreset3D, string][]
          ).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setFocusTarget(null);
                triggerCameraPreset3D(preset);
              }}
              className={`px-2.5 py-1 rounded-md transition ${
                cameraPreset3D === preset
                  ? "bg-[#2585D8] text-white font-semibold shadow-sm"
                  : "text-[#172B45] hover:bg-[#EAF4FF] hover:text-[#142D50]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {selectedRoom && (
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FFFFFF]/95 backdrop-blur-md border border-[#DCE6F0] text-[11px] text-[#172B45] shadow-md">
            <span className="font-semibold text-[#142D50]">{selectedRoom.name}</span>
            <span className="text-[#64748B] font-mono">
              {formatLength(selectedRoom.length, displayUnit, 1)} ×{" "}
              {formatLength(selectedRoom.width, displayUnit, 1)}
            </span>
            <button
              type="button"
              onClick={() =>
                handleFocus(
                  [
                    selectedRoom.x + selectedRoom.length / 2,
                    selectedRoom.height * 0.4,
                    selectedRoom.y + selectedRoom.width / 2,
                  ],
                  Math.max(selectedRoom.length, selectedRoom.width)
                )
              }
              className="text-[#2585D8] font-semibold hover:underline ml-1"
            >
              Focus
            </button>
          </div>
        )}
      </div>

      <Canvas shadows camera={{ fov: 42, near: 0.1, far: 500 }}>
        <color attach="background" args={["#EBF1F8"]} />
        <hemisphereLight args={["#FFFFFF", "#CBD5E1", 0.75]} />
        <ambientLight intensity={0.45} />
        <directionalLight
          position={[35, 50, 28]}
          intensity={1.05}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />

        {settings.showGrid && (
          <gridHelper args={[140, 70, "#C4D4E4", "#DCE6F0"]} position={[center[0], 0, center[2]]} />
        )}

        <CameraRig
          center={center}
          span={span}
          preset={cameraPreset3D}
          trigger={cameraTrigger}
          focusTarget={focusTarget}
        />

        {visibleRooms.map((room, idx) => (
          <RoomMesh
            key={room.id}
            room={room}
            doors={layout.doors}
            viewMode={viewMode3D}
            settings={settings}
            isSelected={selection?.kind === "room" && selection.ids.includes(room.id)}
            isHovered={hoveredId === room.id}
            isHighlighted={highlightedIds.rooms.includes(room.id)}
            explodeOffset={viewMode3D === "exploded" ? (idx % 3) * 1.4 : 0}
            onSelect={(id) => setSelection({ kind: "room", ids: [id] })}
            onFocus={handleFocus}
            onHover={setHoveredId}
          />
        ))}

        {visibleEquipment.map((eq) => (
          <EquipmentMesh
            key={eq.id}
            eq={eq}
            settings={settings}
            isSelected={selection?.kind === "equipment" && selection.ids.includes(eq.id)}
            isHovered={hoveredId === eq.id}
            isHighlighted={highlightedIds.equipment.includes(eq.id)}
            onSelect={(id) => setSelection({ kind: "equipment", ids: [id] })}
            onFocus={handleFocus}
            onHover={setHoveredId}
          />
        ))}

        {visibleFlows.map((flow) => {
          if (flow.points.length < 2) return null;
          const pts3d = flow.points.map((p) => planToWorld3D(p.x, p.y, 0.25));
          return (
            <Line
              key={flow.id}
              points={pts3d}
              color={flow.type === "material" ? "#059669" : "#2585D8"}
              lineWidth={2.5}
              dashed={flow.type === "personnel"}
            />
          );
        })}
      </Canvas>
    </div>
  );
};
