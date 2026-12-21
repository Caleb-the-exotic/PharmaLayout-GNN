import React, { useMemo, useState } from "react";
import {
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FlaskConical,
  Gauge,
  Info,
  Layers,
  Plus,
  Search,
  Wind,
} from "lucide-react";
import {
  ALL_ROOM_TYPES,
  EQUIPMENT_LIBRARY,
  ROOM_PURPOSES,
  type EquipmentSpec,
} from "../config/pharmaConfig";
import { useLayoutStore } from "../store/useLayoutStore";
import type { EquipmentCategory, RoomType } from "../types/layout";

interface EquipmentPaletteProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const EQUIPMENT_GROUPS: {
  id: string;
  label: string;
  categories: EquipmentCategory[];
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: "vessels",
    label: "Vessels & Tanks",
    categories: ["mixing_vessel", "reactor", "storage_tank"],
    icon: FlaskConical,
  },
  {
    id: "sterile",
    label: "Sterile & Filling",
    categories: ["filling_machine", "autoclave"],
    icon: Cpu,
  },
  {
    id: "osd",
    label: "Solid Dosage (OSD)",
    categories: ["granulator", "dryer", "tablet_press", "coating_machine", "packaging_machine"],
    icon: Gauge,
  },
  {
    id: "utilities",
    label: "HVAC & Utilities",
    categories: ["hvac_unit"],
    icon: Wind,
  },
];

export const EquipmentPalette: React.FC<EquipmentPaletteProps> = ({
  collapsed,
  onToggleCollapse,
}) => {
  const [tab, setTab] = useState<"equipment" | "rooms">("equipment");
  const [search, setSearch] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    vessels: true,
    sterile: true,
    osd: true,
    utilities: true,
  });
  const [hoveredInfo, setHoveredInfo] = useState<{
    title: string;
    description: string;
    top: number;
    left: number;
  } | null>(null);

  const layout = useLayoutStore((s) => s.layout);
  const selection = useLayoutStore((s) => s.selection);
  const pendingRoomType = useLayoutStore((s) => s.pendingRoomType);
  const setPendingRoomType = useLayoutStore((s) => s.setPendingRoomType);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const addRoom = useLayoutStore((s) => s.addRoom);
  const addEquipment = useLayoutStore((s) => s.addEquipment);

  const query = search.trim().toLowerCase();

  const filteredRooms = useMemo(
    () => ALL_ROOM_TYPES.filter((rt) => rt.toLowerCase().includes(query)),
    [query]
  );

  if (collapsed) {
    return (
      <div className="w-10 bg-[#FFFFFF] border-r border-[#DCE6F0] flex flex-col items-center py-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Equipment & Room Library"
          aria-label="Expand Equipment and Room Library"
          className="p-1.5 rounded-md hover:bg-[#F0F6FC] text-[#142D50]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const selectedRoomId =
    selection?.kind === "room" && selection.ids.length > 0
      ? selection.ids[0]
      : layout?.rooms[0]?.id ?? null;

  const selectedRoomName =
    layout?.rooms.find((r) => r.id === selectedRoomId)?.name ?? "None";

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, category: EquipmentCategory) => {
    e.dataTransfer.setData("application/x-pharma-equipment", category);
    e.dataTransfer.effectAllowed = "copy";
  };

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const showInfoAt = (
    e: React.SyntheticEvent<HTMLElement>,
    title: string,
    description: string
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setHoveredInfo({
      title,
      description,
      top: Math.min(window.innerHeight - 130, Math.max(60, rect.top - 10)),
      left: rect.right + 10,
    });
  };

  return (
    <aside
      aria-label="Equipment and Room Library"
      className="relative w-64 bg-[#FFFFFF] border-r border-[#DCE6F0] flex flex-col shrink-0 overflow-hidden"
    >
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-2.5 py-2 border-b border-[#DCE6F0]">
        <div className="flex gap-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab("equipment")}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 transition ${
              tab === "equipment"
                ? "bg-[#EAF4FF] text-[#2585D8] border border-[#D5E9FA]"
                : "text-[#64748B] hover:text-[#142D50] hover:bg-[#F0F6FC]"
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            Equipment
          </button>
          <button
            type="button"
            onClick={() => setTab("rooms")}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 transition ${
              tab === "rooms"
                ? "bg-[#EAF4FF] text-[#2585D8] border border-[#D5E9FA]"
                : "text-[#64748B] hover:text-[#142D50] hover:bg-[#F0F6FC]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Rooms
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse Library Sidebar"
          aria-label="Collapse Library Sidebar"
          className="p-1 rounded-md hover:bg-[#F0F6FC] text-[#64748B] hover:text-[#142D50]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Search Input */}
      <div className="p-2.5 border-b border-[#DCE6F0]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === "equipment" ? "Search equipment..." : "Search room types..."}
            aria-label={tab === "equipment" ? "Search equipment" : "Search room types"}
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45] placeholder:text-[#64748B] focus:bg-[#FFFFFF] focus:border-[#2585D8] focus:outline-none"
          />
        </div>
        {tab === "equipment" && (
          <div className="mt-1.5 text-[10px] text-[#64748B] truncate px-0.5">
            Target room: <span className="text-[#142D50] font-semibold">{selectedRoomName}</span>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 bg-[#F4F7FB]/50">
        {tab === "equipment" ? (
          EQUIPMENT_GROUPS.map((group) => {
            const GroupIcon = group.icon;
            const items: EquipmentSpec[] = group.categories
              .map((c) => EQUIPMENT_LIBRARY[c])
              .filter(
                (spec) =>
                  spec.label.toLowerCase().includes(query) ||
                  spec.category.toLowerCase().includes(query)
              );

            if (items.length === 0) return null;
            const isOpen = openGroups[group.id] ?? true;

            return (
              <div
                key={group.id}
                className="rounded-lg border border-[#DCE6F0] bg-[#FFFFFF] overflow-hidden shadow-[0_1px_2px_rgba(20,45,80,0.03)]"
              >
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="w-full px-2.5 py-2 flex items-center justify-between text-[11px] font-semibold text-[#142D50] bg-[#EAF4FF]/60 hover:bg-[#EAF4FF] transition"
                >
                  <span className="flex items-center gap-1.5">
                    <GroupIcon className="w-3.5 h-3.5 text-[#2585D8]" />
                    {group.label}
                  </span>
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
                  )}
                </button>

                {isOpen && (
                  <div className="p-1.5 space-y-1.5">
                    {items.map((spec) => (
                      <div
                        key={spec.category}
                        draggable
                        onDragStart={(e) => handleDragStart(e, spec.category)}
                        className="group rounded-md bg-[#F4F7FB] hover:bg-[#F0F6FC] border border-[#DCE6F0] hover:border-[#2585D8]/60 px-2 py-1.5 flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing transition"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/10"
                              style={{ backgroundColor: spec.color }}
                            />
                            <span className="text-xs font-semibold text-[#172B45] truncate">
                              {spec.label}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-[#64748B] mt-0.5">
                            {spec.defaultLength}×{spec.defaultWidth}×{spec.defaultHeight}m · Clr{" "}
                            {spec.maintenanceClearance}m
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onMouseEnter={(e) =>
                              showInfoAt(
                                e,
                                spec.label,
                                `${spec.description} Compatible: ${spec.compatibleRoomTypes.join(", ")}.`
                              )
                            }
                            onMouseLeave={() => setHoveredInfo(null)}
                            onFocus={(e) =>
                              showInfoAt(
                                e,
                                spec.label,
                                `${spec.description} Compatible: ${spec.compatibleRoomTypes.join(", ")}.`
                              )
                            }
                            onBlur={() => setHoveredInfo(null)}
                            aria-label={`Info about ${spec.label}`}
                            className="p-1 rounded-md text-[#64748B] hover:text-[#2585D8] hover:bg-[#EAF4FF] transition"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (selectedRoomId) addEquipment(spec.category, selectedRoomId);
                            }}
                            disabled={!selectedRoomId}
                            title={`Add ${spec.label} to ${selectedRoomName}`}
                            aria-label={`Add ${spec.label}`}
                            className="p-1 rounded-md bg-[#2585D8] hover:bg-[#1D416B] text-white disabled:opacity-35 transition shadow-sm"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="space-y-1.5">
            <p className="text-[11px] text-[#64748B] px-1 pb-1">
              Hover &ldquo;i&rdquo; for room purpose, click + to add, or click room to place on 2D canvas.
            </p>
            {filteredRooms.map((rt: RoomType) => {
              const active = pendingRoomType === rt;
              const purpose = ROOM_PURPOSES[rt];
              return (
                <div
                  key={rt}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-xs border flex items-center justify-between gap-1.5 transition ${
                    active
                      ? "bg-[#EAF4FF] border-[#2585D8] text-[#142D50] font-semibold"
                      : "bg-[#FFFFFF] border-[#DCE6F0] text-[#172B45] hover:bg-[#F0F6FC]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setPendingRoomType(rt);
                      setActiveTool("add_room");
                    }}
                    className="flex-1 text-left truncate"
                  >
                    {rt}
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onMouseEnter={(e) => showInfoAt(e, rt, purpose)}
                      onMouseLeave={() => setHoveredInfo(null)}
                      onFocus={(e) => showInfoAt(e, rt, purpose)}
                      onBlur={() => setHoveredInfo(null)}
                      aria-label={`Info about ${rt}`}
                      className="p-1 rounded-md text-[#64748B] hover:text-[#2585D8] hover:bg-[#EAF4FF] transition"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => addRoom(rt, 2, 2)}
                      title={`Add ${rt} to layout`}
                      aria-label={`Add ${rt}`}
                      className="p-1 rounded-md bg-[#2585D8] hover:bg-[#1D416B] text-white transition shadow-sm"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Hover Info Card */}
      {hoveredInfo && (
        <div
          role="tooltip"
          style={{ top: hoveredInfo.top, left: hoveredInfo.left }}
          className="fixed z-50 w-64 p-3 rounded-xl bg-[#FFFFFF] border border-[#DCE6F0] shadow-xl pointer-events-none space-y-1"
        >
          <div className="text-xs font-bold text-[#142D50]">{hoveredInfo.title}</div>
          <p className="text-[11px] text-[#64748B] leading-relaxed">{hoveredInfo.description}</p>
        </div>
      )}
    </aside>
  );
};
