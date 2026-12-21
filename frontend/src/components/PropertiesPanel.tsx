import React, { useState } from "react";
import { ChevronDown, ChevronRight, Copy, Sliders, Trash2 } from "lucide-react";
import {
  ALL_ROOM_TYPES,
  DEFAULT_PRESSURE_RULE,
  EQUIPMENT_LIBRARY,
  ISO_CLASSES,
  ISO_COLORS,
} from "../config/pharmaConfig";
import { useLayoutStore } from "../store/useLayoutStore";
import type { IsoClass, RoomType, SwingDirection, WallSide } from "../types/layout";
import { displayToMeters, formatArea, metersToDisplay } from "../utils/coordinates";
import { computeRoomArea, deriveAdjacencyGraph } from "../utils/geometry";

interface NumberInputProps {
  label: string;
  value: number;
  min?: number;
  step?: number;
  disabled?: boolean;
  onCommit: (val: number) => void;
}

const ValidatedNumberInput: React.FC<NumberInputProps> = ({
  label,
  value,
  min = 0.1,
  step = 0.1,
  disabled = false,
  onCommit,
}) => {
  const [text, setText] = useState(String(Number(value.toFixed(2))));
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    setText(String(Number(value.toFixed(2))));
    setError(null);
  }, [value]);

  const handleBlur = () => {
    const parsed = Number(text);
    if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
      setError("Invalid number");
      return;
    }
    if (parsed < min) {
      setError(`Min ${min}`);
      return;
    }
    setError(null);
    onCommit(parsed);
  };

  return (
    <label className="block">
      <span className="text-[11px] font-medium text-[#64748B]">{label}</span>
      <input
        type="number"
        step={step}
        disabled={disabled}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleBlur();
        }}
        className={`mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border text-xs text-[#172B45] focus:bg-[#FFFFFF] focus:outline-none ${
          error ? "border-red-500" : "border-[#DCE6F0] focus:border-[#2585D8]"
        } disabled:opacity-50`}
      />
      {error && <span className="text-[10px] text-red-600">{error}</span>}
    </label>
  );
};

interface AccordionSectionProps {
  title: string;
  defaultOpen?: boolean;
  badge?: string;
  children: React.ReactNode;
}

const AccordionSection: React.FC<AccordionSectionProps> = ({
  title,
  defaultOpen = true,
  badge,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-[#DCE6F0] bg-[#FFFFFF] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-[#142D50] bg-[#EAF4FF]/65 hover:bg-[#EAF4FF] transition"
      >
        <span className="flex items-center gap-2">
          {title}
          {badge && (
            <span className="px-1.5 py-0.5 rounded bg-[#FFFFFF] border border-[#D5E9FA] text-[10px] font-mono text-[#2585D8]">
              {badge}
            </span>
          )}
        </span>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
        )}
      </button>
      {open && (
        <div className="px-3 pb-3 pt-2 space-y-2.5 border-t border-[#DCE6F0]">{children}</div>
      )}
    </div>
  );
};

export const PropertiesPanel: React.FC = () => {
  const layout = useLayoutStore((s) => s.layout);
  const selection = useLayoutStore((s) => s.selection);
  const displayUnit = useLayoutStore((s) => s.displayUnit);

  const updateRoom = useLayoutStore((s) => s.updateRoom);
  const updateEquipment = useLayoutStore((s) => s.updateEquipment);
  const updateDoor = useLayoutStore((s) => s.updateDoor);
  const updatePressureRule = useLayoutStore((s) => s.updatePressureRule);
  const deleteSelected = useLayoutStore((s) => s.deleteSelected);
  const duplicateSelected = useLayoutStore((s) => s.duplicateSelected);

  if (!layout) return null;

  const activeRule = layout.pressureRules[0] ?? DEFAULT_PRESSURE_RULE;
  const adjacency = deriveAdjacencyGraph(layout.rooms, layout.doors, layout.connections);

  if (!selection || selection.ids.length === 0) {
    return (
      <div className="p-3 space-y-3 text-xs bg-[#F4F7FB]/50 min-h-full">
        <div className="p-3 rounded-lg bg-[#FFFFFF] border border-[#DCE6F0] text-[#64748B] leading-relaxed">
          Select a <span className="text-[#142D50] font-semibold">room</span>,{" "}
          <span className="text-[#142D50] font-semibold">equipment item</span>,{" "}
          <span className="text-[#142D50] font-semibold">door</span>, or{" "}
          <span className="text-[#142D50] font-semibold">flow route</span> in 2D or 3D to inspect
          and edit its properties.
        </div>

        <AccordionSection title="Pressure & Zoning Rules" defaultOpen>
          <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] pb-1">
            <Sliders className="w-3.5 h-3.5 text-[#2585D8]" />
            Facility-wide cascade thresholds
          </div>
          <ValidatedNumberInput
            label="Min Differential (Pa)"
            value={activeRule.minDifferentialPa}
            min={0}
            step={1}
            onCommit={(v) => updatePressureRule({ ...activeRule, minDifferentialPa: v })}
          />
          <ValidatedNumberInput
            label="High Cascade Differential (Pa)"
            value={activeRule.highCascadeDifferentialPa}
            min={0}
            step={1}
            onCommit={(v) => updatePressureRule({ ...activeRule, highCascadeDifferentialPa: v })}
          />
          <ValidatedNumberInput
            label="Max ISO Jump Without Airlock"
            value={activeRule.maxIsoJumpWithoutAirlock}
            min={0}
            step={1}
            onCommit={(v) =>
              updatePressureRule({ ...activeRule, maxIsoJumpWithoutAirlock: Math.round(v) })
            }
          />
        </AccordionSection>
      </div>
    );
  }

  const primaryId = selection.ids[0];

  if (selection.kind === "room") {
    const room = layout.rooms.find((r) => r.id === primaryId);
    if (!room) return null;

    const connectedNames = adjacency
      .filter((e) => e.via !== "shared_wall" && (e.fromRoomId === room.id || e.toRoomId === room.id))
      .map((e) => {
        const otherId = e.fromRoomId === room.id ? e.toRoomId : e.fromRoomId;
        return layout.rooms.find((r) => r.id === otherId)?.name ?? otherId;
      });

    const airlocks = layout.rooms.filter((r) => r.type === "PAL" || r.type === "MAL");

    return (
      <div className="p-3 space-y-2.5 text-xs overflow-y-auto bg-[#F4F7FB]/50 min-h-full">
        <div className="flex items-center justify-between px-1">
          <div className="min-w-0">
            <div className="font-bold text-[#142D50] truncate">{room.name}</div>
            <div className="text-[10px] text-[#64748B] font-mono">{room.id}</div>
          </div>
          <div className="flex gap-1 shrink-0">
            <button
              type="button"
              onClick={duplicateSelected}
              title="Duplicate Room"
              aria-label="Duplicate selected room"
              className="p-1.5 rounded-md bg-[#FFFFFF] border border-[#DCE6F0] hover:bg-[#F0F6FC] text-[#142D50]"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Delete room "${room.name}"?`)) {
                  deleteSelected();
                }
              }}
              title="Delete Room"
              aria-label="Delete selected room"
              className="p-1.5 rounded-md bg-red-50 border border-red-200 hover:bg-red-100 text-red-600"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 1. General Information */}
        <AccordionSection title="1. General Information" defaultOpen>
          <label className="block">
            <span className="text-[11px] font-medium text-[#64748B]">Room Name</span>
            <input
              type="text"
              value={room.name}
              onChange={(e) => updateRoom(room.id, { name: e.target.value })}
              className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45] focus:bg-[#FFFFFF] focus:border-[#2585D8] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-[#64748B]">Room Type</span>
            <select
              value={room.type}
              onChange={(e) => updateRoom(room.id, { type: e.target.value as RoomType })}
              className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45] focus:bg-[#FFFFFF] focus:border-[#2585D8] focus:outline-none"
            >
              {ALL_ROOM_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {rt}
                </option>
              ))}
            </select>
          </label>
        </AccordionSection>

        {/* 2. Dimensions & Geometry */}
        <AccordionSection
          title="2. Dimensions & Geometry"
          badge={formatArea(computeRoomArea(room), displayUnit, 1)}
          defaultOpen
        >
          <div className="grid grid-cols-2 gap-2">
            <ValidatedNumberInput
              label={`X (${displayUnit})`}
              value={metersToDisplay(room.x, displayUnit)}
              min={-500}
              onCommit={(v) => updateRoom(room.id, { x: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label={`Y (${displayUnit})`}
              value={metersToDisplay(room.y, displayUnit)}
              min={-500}
              onCommit={(v) => updateRoom(room.id, { y: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label={`Length (${displayUnit})`}
              value={metersToDisplay(room.length, displayUnit)}
              min={1}
              onCommit={(v) => updateRoom(room.id, { length: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label={`Width (${displayUnit})`}
              value={metersToDisplay(room.width, displayUnit)}
              min={1}
              onCommit={(v) => updateRoom(room.id, { width: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label={`Height (${displayUnit})`}
              value={metersToDisplay(room.height, displayUnit)}
              min={2}
              onCommit={(v) => updateRoom(room.id, { height: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label="Rotation (deg)"
              value={room.rotation}
              min={-360}
              step={15}
              onCommit={(v) => updateRoom(room.id, { rotation: v })}
            />
          </div>
          <div className="px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] flex justify-between">
            <span className="text-[#64748B]">Computed Area</span>
            <span className="font-mono font-semibold text-[#142D50]">
              {formatArea(computeRoomArea(room), displayUnit, 2)}
            </span>
          </div>
        </AccordionSection>

        {/* 3. ISO Classification */}
        <AccordionSection title="3. ISO Classification" badge={room.isoClass} defaultOpen>
          <label className="block">
            <span className="text-[11px] font-medium text-[#64748B]">Cleanroom Class</span>
            <select
              value={room.isoClass}
              onChange={(e) => updateRoom(room.id, { isoClass: e.target.value as IsoClass })}
              className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45] focus:bg-[#FFFFFF] focus:border-[#2585D8] focus:outline-none"
            >
              {ISO_CLASSES.map((iso) => (
                <option key={iso} value={iso}>
                  {ISO_COLORS[iso].label}
                </option>
              ))}
            </select>
          </label>
        </AccordionSection>

        {/* 4. Pressure & Zoning */}
        <AccordionSection title="4. Pressure & Zoning" badge={`${room.pressurePa} Pa`} defaultOpen>
          <ValidatedNumberInput
            label="Differential Pressure (Pa)"
            value={room.pressurePa}
            min={-100}
            step={5}
            onCommit={(v) => updateRoom(room.id, { pressurePa: v })}
          />
        </AccordionSection>

        {/* 5. Capacity & Function */}
        <AccordionSection title="5. Capacity & Function" defaultOpen={false}>
          <ValidatedNumberInput
            label="Operator Capacity (staff)"
            value={room.capacity}
            min={0}
            step={1}
            onCommit={(v) => updateRoom(room.id, { capacity: Math.round(v) })}
          />
          <label className="block">
            <span className="text-[11px] font-medium text-[#64748B]">Operational Function</span>
            <input
              type="text"
              value={room.function}
              onChange={(e) => updateRoom(room.id, { function: e.target.value })}
              className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45] focus:bg-[#FFFFFF] focus:border-[#2585D8] focus:outline-none"
            />
          </label>
        </AccordionSection>

        {/* 6. Airlock Assignment */}
        <AccordionSection title="6. Airlock Assignment" defaultOpen={false}>
          <label className="block">
            <span className="text-[11px] font-medium text-[#64748B]">Assigned Airlock (PAL / MAL)</span>
            <select
              value={room.assignedAirlockId ?? ""}
              onChange={(e) =>
                updateRoom(room.id, { assignedAirlockId: e.target.value || null })
              }
              className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45]"
            >
              <option value="">None</option>
              {airlocks.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type})
                </option>
              ))}
            </select>
          </label>
        </AccordionSection>

        {/* 7. Connected Rooms */}
        <AccordionSection
          title="7. Connected Rooms"
          badge={String(connectedNames.length)}
          defaultOpen={false}
        >
          <div className="flex flex-wrap gap-1.5">
            {connectedNames.length === 0 ? (
              <span className="text-[#64748B]">No door or corridor connections</span>
            ) : (
              connectedNames.map((n) => (
                <span
                  key={n}
                  className="px-2 py-0.5 rounded-md bg-[#EAF4FF] border border-[#D5E9FA] text-[10px] font-medium text-[#142D50]"
                >
                  {n}
                </span>
              ))
            )}
          </div>
        </AccordionSection>
      </div>
    );
  }

  if (selection.kind === "equipment") {
    const eq = layout.equipment.find((e) => e.id === primaryId);
    if (!eq) return null;
    const spec = EQUIPMENT_LIBRARY[eq.category];

    return (
      <div className="p-3 space-y-2.5 text-xs overflow-y-auto bg-[#F4F7FB]/50 min-h-full">
        <div className="flex items-center justify-between px-1">
          <div className="min-w-0">
            <div className="font-bold text-[#142D50] truncate">{eq.name}</div>
            <div className="text-[10px] text-[#64748B] font-mono">{eq.id}</div>
          </div>
          <div className="flex gap-1 shrink-0">
            <button
              type="button"
              onClick={duplicateSelected}
              title="Duplicate Equipment"
              aria-label="Duplicate selected equipment"
              className="p-1.5 rounded-md bg-[#FFFFFF] border border-[#DCE6F0] hover:bg-[#F0F6FC] text-[#142D50]"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Delete equipment "${eq.name}"?`)) {
                  deleteSelected();
                }
              }}
              title="Delete Equipment"
              aria-label="Delete selected equipment"
              className="p-1.5 rounded-md bg-red-50 border border-red-200 hover:bg-red-100 text-red-600"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <AccordionSection title="General & Assignment" defaultOpen>
          <label className="block">
            <span className="text-[11px] font-medium text-[#64748B]">Label / Name</span>
            <input
              type="text"
              value={eq.name}
              onChange={(e) => updateEquipment(eq.id, { name: e.target.value })}
              className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45] focus:bg-[#FFFFFF] focus:border-[#2585D8] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-[#64748B]">Assigned Room</span>
            <select
              value={eq.roomId}
              onChange={(e) => updateEquipment(eq.id, { roomId: e.target.value })}
              className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45]"
            >
              {layout.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.type})
                </option>
              ))}
            </select>
          </label>
        </AccordionSection>

        <AccordionSection title="Dimensions & Clearances" defaultOpen>
          <div className="grid grid-cols-2 gap-2">
            <ValidatedNumberInput
              label={`X (${displayUnit})`}
              value={metersToDisplay(eq.x, displayUnit)}
              min={-500}
              onCommit={(v) => updateEquipment(eq.id, { x: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label={`Y (${displayUnit})`}
              value={metersToDisplay(eq.y, displayUnit)}
              min={-500}
              onCommit={(v) => updateEquipment(eq.id, { y: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label={`Length (${displayUnit})`}
              value={metersToDisplay(eq.length, displayUnit)}
              min={0.3}
              disabled={!spec?.resizable}
              onCommit={(v) => updateEquipment(eq.id, { length: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label={`Width (${displayUnit})`}
              value={metersToDisplay(eq.width, displayUnit)}
              min={0.3}
              disabled={!spec?.resizable}
              onCommit={(v) => updateEquipment(eq.id, { width: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label={`Height (${displayUnit})`}
              value={metersToDisplay(eq.height, displayUnit)}
              min={0.3}
              disabled={!spec?.resizable}
              onCommit={(v) => updateEquipment(eq.id, { height: displayToMeters(v, displayUnit) })}
            />
            <ValidatedNumberInput
              label="Rotation (deg)"
              value={eq.rotation}
              min={-360}
              step={15}
              onCommit={(v) => updateEquipment(eq.id, { rotation: v })}
            />
            <ValidatedNumberInput
              label={`Maint. Clear (${displayUnit})`}
              value={metersToDisplay(eq.maintenanceClearance, displayUnit)}
              min={0}
              onCommit={(v) =>
                updateEquipment(eq.id, { maintenanceClearance: displayToMeters(v, displayUnit) })
              }
            />
            <ValidatedNumberInput
              label={`Oper. Clear (${displayUnit})`}
              value={metersToDisplay(eq.operatorClearance, displayUnit)}
              min={0}
              onCommit={(v) =>
                updateEquipment(eq.id, { operatorClearance: displayToMeters(v, displayUnit) })
              }
            />
          </div>

          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={eq.allowOutsideRoom}
              onChange={(e) => updateEquipment(eq.id, { allowOutsideRoom: e.target.checked })}
              className="rounded border-[#DCE6F0] accent-[#2585D8]"
            />
            <span className="text-[#172B45]">Allow placement outside room</span>
          </label>
        </AccordionSection>
      </div>
    );
  }

  if (selection.kind === "door") {
    const door = layout.doors.find((d) => d.id === primaryId);
    if (!door) return null;

    return (
      <div className="p-3 space-y-3 text-xs bg-[#F4F7FB]/50 min-h-full">
        <div className="flex items-center justify-between">
          <div className="font-bold text-[#142D50]">Door Properties</div>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Delete selected door?")) deleteSelected();
            }}
            aria-label="Delete door"
            className="p-1.5 rounded-md bg-red-50 border border-red-200 hover:bg-red-100 text-red-600"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <label className="block">
          <span className="text-[11px] font-medium text-[#64748B]">Wall</span>
          <select
            value={door.wall}
            onChange={(e) => updateDoor(door.id, { wall: e.target.value as WallSide })}
            className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#FFFFFF] border border-[#DCE6F0] text-xs text-[#172B45]"
          >
            <option value="north">North</option>
            <option value="south">South</option>
            <option value="east">East</option>
            <option value="west">West</option>
          </select>
        </label>

        <ValidatedNumberInput
          label="Position (0..1)"
          value={door.position}
          min={0.05}
          step={0.05}
          onCommit={(v) => updateDoor(door.id, { position: Math.min(0.95, Math.max(0.05, v)) })}
        />

        <ValidatedNumberInput
          label={`Width (${displayUnit})`}
          value={metersToDisplay(door.width, displayUnit)}
          min={0.6}
          onCommit={(v) => updateDoor(door.id, { width: displayToMeters(v, displayUnit) })}
        />

        <label className="block">
          <span className="text-[11px] font-medium text-[#64748B]">Swing Direction</span>
          <select
            value={door.swingDirection}
            onChange={(e) =>
              updateDoor(door.id, { swingDirection: e.target.value as SwingDirection })
            }
            className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#FFFFFF] border border-[#DCE6F0] text-xs text-[#172B45]"
          >
            <option value="inward_left">Inward Left</option>
            <option value="inward_right">Inward Right</option>
            <option value="outward_left">Outward Left</option>
            <option value="outward_right">Outward Right</option>
            <option value="sliding">Sliding</option>
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-[#64748B]">Connected Room</span>
          <select
            value={door.connectedRoomId ?? ""}
            onChange={(e) =>
              updateDoor(door.id, { connectedRoomId: e.target.value || null })
            }
            className="mt-1 w-full px-2.5 py-1.5 rounded-md bg-[#FFFFFF] border border-[#DCE6F0] text-xs text-[#172B45]"
          >
            <option value="">None (Exterior/Corridor)</option>
            {layout.rooms
              .filter((r) => r.id !== door.roomId)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
        </label>
      </div>
    );
  }

  return (
    <div className="p-3 space-y-3 text-xs bg-[#F4F7FB]/50 min-h-full">
      <div className="flex items-center justify-between">
        <div className="font-bold text-[#142D50]">Flow Route</div>
        <button
          type="button"
          onClick={() => {
            if (window.confirm("Delete selected flow route?")) deleteSelected();
          }}
          aria-label="Delete flow route"
          className="p-1.5 rounded-md bg-red-50 border border-red-200 hover:bg-red-100 text-red-600"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="text-[#64748B]">ID: {primaryId}</div>
    </div>
  );
};
