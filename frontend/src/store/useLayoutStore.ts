import { create } from "zustand";
import * as api from "../api/client";
import {
  DEFAULT_ROOM_DEFAULTS,
  EQUIPMENT_LIBRARY,
} from "../config/pharmaConfig";
import type {
  CameraPreset3D,
  CanonicalLayout,
  DisplayUnit,
  Door,
  EditorTool,
  Equipment,
  EquipmentCategory,
  FlowLayerFilter,
  FlowRoute,
  LayoutSummary,
  Point2D,
  PressureRule,
  Room,
  RoomType,
  SaveStatus,
  SelectionTarget,
  Viewer3DSettings,
  ViewLayoutMode,
  ViewMode3D,
  ZoningOverlayMode,
} from "../types/layout";
import { clampEquipmentToRoom } from "../utils/geometry";

export interface HistoryCommand {
  label: string;
  before: CanonicalLayout;
  after: CanonicalLayout;
}

interface LayoutStoreState {
  layout: CanonicalLayout | null;
  summaries: LayoutSummary[];
  alternatives: CanonicalLayout[];
  undoStack: HistoryCommand[];
  redoStack: HistoryCommand[];
  selection: SelectionTarget;
  clipboard: { kind: "room"; items: Room[] } | { kind: "equipment"; items: Equipment[] } | null;
  highlightedIds: { rooms: string[]; equipment: string[]; flows: string[] };

  // UI & View settings
  viewLayoutMode: ViewLayoutMode;
  viewMode3D: ViewMode3D;
  viewer3DSettings: Viewer3DSettings;
  cameraPreset3D: CameraPreset3D;
  cameraTrigger: number;
  activeTool: EditorTool;
  pendingRoomType: RoomType;
  displayUnit: DisplayUnit;
  gridSpacingM: number;
  snapToGrid: boolean;
  showGrid: boolean;
  showClearances: boolean;
  showAdjacency: boolean;
  flowFilter: FlowLayerFilter;
  zoningOverlay: ZoningOverlayMode;
  zoom2D: number;
  pan2D: Point2D;
  cursorMeters: Point2D | null;
  fitTrigger2D: number;

  // Backend status
  saveStatus: SaveStatus;
  saveError: string | null;
  isLoading: boolean;
  backendError: string | null;
  ifcAvailable: boolean;

  // Actions
  initialize: () => Promise<void>;
  refreshSummaries: () => Promise<void>;
  loadLayoutById: (id: string) => Promise<void>;
  generateNewAlternatives: (facilityName?: string, count?: number) => Promise<void>;
  saveCurrentLayout: () => Promise<void>;
  saveAsNewLayout: (newName: string) => Promise<void>;
  duplicateCurrentLayout: () => Promise<void>;
  resetCurrentLayout: () => Promise<void>;
  deleteLayoutById: (id: string) => Promise<void>;
  markPreferred: (id: string) => Promise<void>;
  importCanonicalLayout: (layout: CanonicalLayout) => Promise<void>;

  // Direct mutation via command pattern
  commitLayoutEdit: (label: string, mutator: (draft: CanonicalLayout) => CanonicalLayout) => void;
  previewLayoutEdit: (mutator: (draft: CanonicalLayout) => CanonicalLayout) => void;
  commitSnapshot: (label: string, before: CanonicalLayout, after: CanonicalLayout) => void;
  undo: () => void;
  redo: () => void;

  // Entity helpers
  addRoom: (type: RoomType, x: number, y: number) => void;
  updateRoom: (id: string, patch: Partial<Room>) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  copySelected: () => void;
  cutSelected: () => void;
  pasteClipboard: (planX?: number, planY?: number) => void;
  rotateSelected: (deltaDeg: number) => void;
  addEquipment: (category: EquipmentCategory, roomId: string, x?: number, y?: number) => void;
  updateEquipment: (id: string, patch: Partial<Equipment>) => void;
  addDoor: (door: Omit<Door, "id">) => void;
  updateDoor: (id: string, patch: Partial<Door>) => void;
  addFlowRoute: (route: Omit<FlowRoute, "id">) => void;
  updatePressureRule: (rule: PressureRule) => void;
  toggleAllowRoomOverlap: () => void;
  applyAILayout: (nextLayout: CanonicalLayout, label?: string) => void;
  applyAIAlternatives: (alts: CanonicalLayout[]) => void;

  // UI setters
  setSelection: (selection: SelectionTarget) => void;
  setHighlightedFromCompliance: (rooms: string[], equipment: string[], flows: string[]) => void;
  setViewLayoutMode: (mode: ViewLayoutMode) => void;
  setViewMode3D: (mode: ViewMode3D) => void;
  updateViewer3DSettings: (patch: Partial<Viewer3DSettings>) => void;
  triggerCameraPreset3D: (preset: CameraPreset3D) => void;
  setActiveTool: (tool: EditorTool) => void;
  setPendingRoomType: (type: RoomType) => void;
  setDisplayUnit: (unit: DisplayUnit) => void;
  setGridSpacingM: (spacing: number) => void;
  setSnapToGrid: (snap: boolean) => void;
  setShowGrid: (show: boolean) => void;
  setShowClearances: (show: boolean) => void;
  setShowAdjacency: (show: boolean) => void;
  setFlowFilter: (filter: FlowLayerFilter) => void;
  setZoningOverlay: (mode: ZoningOverlayMode) => void;
  setZoom2D: (zoom: number) => void;
  setPan2D: (pan: Point2D) => void;
  setCursorMeters: (pt: Point2D | null) => void;
  triggerFit2D: () => void;
  clearBackendError: () => void;
}

function cloneLayout(layout: CanonicalLayout): CanonicalLayout {
  return JSON.parse(JSON.stringify(layout)) as CanonicalLayout;
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutosave(saveFn: () => Promise<void>) {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    void saveFn();
  }, 1500);
}

export const useLayoutStore = create<LayoutStoreState>((set, get) => ({
  layout: null,
  summaries: [],
  alternatives: [],
  undoStack: [],
  redoStack: [],
  selection: null,
  clipboard: null,
  highlightedIds: { rooms: [], equipment: [], flows: [] },

  viewLayoutMode: (typeof window !== "undefined" && (localStorage.getItem("pl_view_mode") as ViewLayoutMode)) || "split",
  viewMode3D: "full",
  viewer3DSettings: {
    showGrid: true,
    showRoomLabels: true,
    showEquipmentLabels: true,
    showRoomBoundaries: true,
    showDimensions: false,
    showDoors: true,
    showClearances: true,
    showFlows: true,
    showAirlocks: true,
  },
  cameraPreset3D: "isometric",
  cameraTrigger: 0,
  activeTool: "select",
  pendingRoomType: "Compounding",
  displayUnit: "m",
  gridSpacingM: 1.0,
  snapToGrid: true,
  showGrid: true,
  showClearances: true,
  showAdjacency: true,
  flowFilter: "both",
  zoningOverlay: "iso",
  zoom2D: 26,
  pan2D: { x: 40, y: 40 },
  cursorMeters: null,
  fitTrigger2D: 0,

  saveStatus: "saved",
  saveError: null,
  isLoading: false,
  backendError: null,
  ifcAvailable: false,

  initialize: async () => {
    set({ isLoading: true, backendError: null });
    try {
      const health = await api.fetchHealth();
      set({ ifcAvailable: health.ifcopenshell_available });

      let summaries = await api.listLayouts();
      if (summaries.length === 0) {
        const generated = await api.generateAlternatives("Sterile & OSD Cleanroom Facility", 3);
        summaries = await api.listLayouts();
        const active = generated[0] ?? null;
        set({
          summaries,
          alternatives: generated,
          layout: active,
          undoStack: [],
          redoStack: [],
          saveStatus: "saved",
          isLoading: false,
        });
        return;
      }

      const activeSummary = summaries.find((s) => s.isPreferred) ?? summaries[0];
      const activeLayout = await api.getLayout(activeSummary.id);

      // Load sibling alternatives ONLY if part of the same alternativeGroup
      const siblingSummaries = activeSummary.alternativeGroup
        ? summaries
            .filter((s) => s.alternativeGroup === activeSummary.alternativeGroup)
            .sort((a, b) => (a.alternativeLabel ?? "Z").localeCompare(b.alternativeLabel ?? "Z"))
        : [];
      const alternatives =
        siblingSummaries.length > 0
          ? await Promise.all(siblingSummaries.map((s) => api.getLayout(s.id)))
          : [activeLayout];

      set({
        summaries,
        alternatives,
        layout: activeLayout,
        undoStack: [],
        redoStack: [],
        saveStatus: "saved",
        isLoading: false,
      });
    } catch (err) {
      set({
        isLoading: false,
        backendError: err instanceof Error ? err.message : "Failed to connect to backend",
      });
    }
  },

  refreshSummaries: async () => {
    const summaries = await api.listLayouts();
    const current = get().layout;
    if (!current) {
      set({ summaries, alternatives: [] });
      return;
    }
    const siblingSummaries = current.alternativeGroup
      ? summaries
          .filter((s) => s.alternativeGroup === current.alternativeGroup)
          .sort((a, b) => (a.alternativeLabel ?? "Z").localeCompare(b.alternativeLabel ?? "Z"))
      : [];
    const alternatives =
      siblingSummaries.length > 0
        ? await Promise.all(siblingSummaries.map((s) => api.getLayout(s.id)))
        : [current];
    set({ summaries, alternatives });
  },

  loadLayoutById: async (id: string) => {
    set({ isLoading: true, backendError: null });
    try {
      const loaded = await api.getLayout(id);
      set({
        layout: loaded,
        undoStack: [],
        redoStack: [],
        selection: null,
        saveStatus: "saved",
        saveError: null,
        isLoading: false,
      });
      await get().refreshSummaries();
    } catch (err) {
      set({
        isLoading: false,
        backendError: err instanceof Error ? err.message : "Failed to load layout",
      });
    }
  },

  generateNewAlternatives: async (facilityName = "Sterile & OSD Cleanroom Facility", count = 3) => {
    set({ isLoading: true, backendError: null });
    try {
      const generated = await api.generateAlternatives(facilityName, count);
      const summaries = await api.listLayouts();
      set({
        summaries,
        alternatives: generated,
        layout: generated[0] ?? null,
        undoStack: [],
        redoStack: [],
        selection: null,
        saveStatus: "saved",
        isLoading: false,
      });
    } catch (err) {
      set({
        isLoading: false,
        backendError: err instanceof Error ? err.message : "Failed to generate alternatives",
      });
    }
  },

  saveCurrentLayout: async () => {
    const current = get().layout;
    if (!current) return;
    set({ saveStatus: "saving", saveError: null });
    try {
      const saved = await api.saveLayout(current);
      const summaries = await api.listLayouts();
      set((state) => ({
        layout: state.layout?.id === saved.id ? state.layout : saved,
        summaries,
        alternatives: state.alternatives.map((a) => (a.id === saved.id ? saved : a)),
        saveStatus: "saved",
        saveError: null,
      }));
    } catch (err) {
      set({
        saveStatus: "error",
        saveError: err instanceof Error ? err.message : "Failed to save layout",
      });
    }
  },

  saveAsNewLayout: async (newName: string) => {
    const current = get().layout;
    if (!current) return;
    const newId = `layout-${Date.now().toString(36)}`;
    const copy: CanonicalLayout = {
      ...cloneLayout(current),
      id: newId,
      name: newName.trim() || `${current.name} (Copy)`,
      isPreferred: false,
    };
    set({ saveStatus: "saving", saveError: null });
    try {
      const created = await api.createLayout(copy, "user");
      set({
        layout: created,
        undoStack: [],
        redoStack: [],
        saveStatus: "saved",
      });
      await get().refreshSummaries();
    } catch (err) {
      set({
        saveStatus: "error",
        saveError: err instanceof Error ? err.message : "Save As failed",
      });
    }
  },

  duplicateCurrentLayout: async () => {
    const current = get().layout;
    if (!current) return;
    set({ isLoading: true });
    try {
      const dup = await api.duplicateLayout(current.id);
      set({
        layout: dup,
        undoStack: [],
        redoStack: [],
        saveStatus: "saved",
        isLoading: false,
      });
      await get().refreshSummaries();
    } catch (err) {
      set({
        isLoading: false,
        backendError: err instanceof Error ? err.message : "Duplicate failed",
      });
    }
  },

  resetCurrentLayout: async () => {
    const current = get().layout;
    if (!current) return;
    set({ isLoading: true });
    try {
      const reset = await api.resetLayout(current.id);
      set({
        layout: reset,
        undoStack: [],
        redoStack: [],
        selection: null,
        saveStatus: "saved",
        isLoading: false,
      });
      await get().refreshSummaries();
    } catch (err) {
      set({
        isLoading: false,
        backendError: err instanceof Error ? err.message : "Reset failed",
      });
    }
  },

  deleteLayoutById: async (id: string) => {
    set({ isLoading: true });
    try {
      await api.deleteLayout(id);
      const summaries = await api.listLayouts();
      if (get().layout?.id === id) {
        const next = summaries[0] ? await api.getLayout(summaries[0].id) : null;
        set({ layout: next, undoStack: [], redoStack: [], selection: null });
      }
      set({ summaries, isLoading: false });
      await get().refreshSummaries();
    } catch (err) {
      set({
        isLoading: false,
        backendError: err instanceof Error ? err.message : "Delete failed",
      });
    }
  },

  markPreferred: async (id: string) => {
    try {
      const updated = await api.markPreferredLayout(id);
      set((state) => ({
        layout: state.layout?.id === id ? updated : state.layout,
      }));
      await get().refreshSummaries();
    } catch (err) {
      set({
        backendError: err instanceof Error ? err.message : "Failed to mark preferred layout",
      });
    }
  },

  importCanonicalLayout: async (imported: CanonicalLayout) => {
    set({ isLoading: true, backendError: null });
    try {
      const uniqueLayout: CanonicalLayout = {
        ...imported,
        id: `layout-${Date.now().toString(36)}`,
      };
      const saved = await api.createLayout(uniqueLayout, "imported");
      set({
        layout: saved,
        undoStack: [],
        redoStack: [],
        selection: null,
        saveStatus: "saved",
        isLoading: false,
      });
      await get().refreshSummaries();
    } catch (err) {
      set({
        isLoading: false,
        backendError: err instanceof Error ? err.message : "Failed to import layout",
      });
    }
  },

  commitLayoutEdit: (label, mutator) => {
    const before = get().layout;
    if (!before) return;
    const after = mutator(cloneLayout(before));
    set((state) => ({
      layout: after,
      undoStack: [...state.undoStack.slice(-49), { label, before, after }],
      redoStack: [],
      saveStatus: "unsaved",
    }));
    scheduleAutosave(get().saveCurrentLayout);
  },

  previewLayoutEdit: (mutator) => {
    const current = get().layout;
    if (!current) return;
    set({ layout: mutator(cloneLayout(current)) });
  },

  commitSnapshot: (label, before, after) => {
    set((state) => ({
      layout: after,
      undoStack: [...state.undoStack.slice(-49), { label, before, after }],
      redoStack: [],
      saveStatus: "unsaved",
    }));
    scheduleAutosave(get().saveCurrentLayout);
  },

  undo: () => {
    const { undoStack, redoStack } = get();
    if (undoStack.length === 0) return;
    const cmd = undoStack[undoStack.length - 1];
    set({
      layout: cloneLayout(cmd.before),
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, cmd],
      saveStatus: "unsaved",
    });
    scheduleAutosave(get().saveCurrentLayout);
  },

  redo: () => {
    const { undoStack, redoStack } = get();
    if (redoStack.length === 0) return;
    const cmd = redoStack[redoStack.length - 1];
    set({
      layout: cloneLayout(cmd.after),
      undoStack: [...undoStack, cmd],
      redoStack: redoStack.slice(0, -1),
      saveStatus: "unsaved",
    });
    scheduleAutosave(get().saveCurrentLayout);
  },

  addRoom: (type, x, y) => {
    const defaults = DEFAULT_ROOM_DEFAULTS[type];
    const id = `rm-${Date.now().toString(36)}`;
    get().commitLayoutEdit(`Add ${type}`, (draft) => {
      draft.rooms.push({
        id,
        name: `${type} ${draft.rooms.length + 1}`,
        type,
        x: Math.round(x * 2) / 2,
        y: Math.round(y * 2) / 2,
        length: defaults.length,
        width: defaults.width,
        height: defaults.height,
        rotation: 0,
        isoClass: defaults.isoClass,
        pressurePa: defaults.pressurePa,
        capacity: defaults.capacity,
        function: `${type} operations`,
        assignedAirlockId: null,
        connectedRoomIds: [],
      });
      return draft;
    });
    set({ selection: { kind: "room", ids: [id] }, activeTool: "select" });
  },

  updateRoom: (id, patch) => {
    get().commitLayoutEdit("Update Room", (draft) => {
      const idx = draft.rooms.findIndex((r) => r.id === id);
      if (idx === -1) return draft;
      draft.rooms[idx] = { ...draft.rooms[idx], ...patch };
      return draft;
    });
  },

  deleteSelected: () => {
    const sel = get().selection;
    if (!sel || sel.ids.length === 0) return;
    const idSet = new Set(sel.ids);

    get().commitLayoutEdit(`Delete ${sel.kind}`, (draft) => {
      if (sel.kind === "room") {
        draft.rooms = draft.rooms.filter((r) => !idSet.has(r.id));
        draft.equipment = draft.equipment.filter((e) => !idSet.has(e.roomId));
        draft.doors = draft.doors.filter(
          (d) => !idSet.has(d.roomId) && !(d.connectedRoomId && idSet.has(d.connectedRoomId))
        );
        draft.connections = draft.connections.filter(
          (c) => !idSet.has(c.fromRoomId) && !idSet.has(c.toRoomId)
        );
      } else if (sel.kind === "equipment") {
        draft.equipment = draft.equipment.filter((e) => !idSet.has(e.id));
      } else if (sel.kind === "door") {
        draft.doors = draft.doors.filter((d) => !idSet.has(d.id));
      } else if (sel.kind === "flow") {
        draft.flowRoutes = draft.flowRoutes.filter((f) => !idSet.has(f.id));
      }
      return draft;
    });
    set({ selection: null });
  },

  duplicateSelected: () => {
    const sel = get().selection;
    if (!sel || sel.ids.length === 0) return;
    const newIds: string[] = [];

    get().commitLayoutEdit(`Duplicate ${sel.kind}`, (draft) => {
      if (sel.kind === "room") {
        for (const id of sel.ids) {
          const orig = draft.rooms.find((r) => r.id === id);
          if (!orig) continue;
          const dupId = `rm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          newIds.push(dupId);
          draft.rooms.push({
            ...orig,
            id: dupId,
            name: `${orig.name} (Copy)`,
            x: orig.x + 1.5,
            y: orig.y + 1.5,
            connectedRoomIds: [],
          });
        }
      } else if (sel.kind === "equipment") {
        for (const id of sel.ids) {
          const orig = draft.equipment.find((e) => e.id === id);
          if (!orig) continue;
          const dupId = `eq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          newIds.push(dupId);
          const room = draft.rooms.find((r) => r.id === orig.roomId);
          const nextEq: Equipment = {
            ...orig,
            id: dupId,
            name: `${orig.name} (Copy)`,
            x: orig.x + 0.8,
            y: orig.y + 0.8,
          };
          if (room && !nextEq.allowOutsideRoom) {
            const clamped = clampEquipmentToRoom(nextEq, room);
            nextEq.x = clamped.x;
            nextEq.y = clamped.y;
          }
          draft.equipment.push(nextEq);
        }
      }
      return draft;
    });
    if (newIds.length > 0 && (sel.kind === "room" || sel.kind === "equipment")) {
      set({ selection: { kind: sel.kind, ids: newIds } });
    }
  },

  copySelected: () => {
    const { layout, selection } = get();
    if (!layout || !selection || selection.ids.length === 0) return;
    const idSet = new Set(selection.ids);
    if (selection.kind === "room") {
      const items = layout.rooms.filter((r) => idSet.has(r.id)).map((r) => ({ ...r }));
      if (items.length > 0) set({ clipboard: { kind: "room", items } });
    } else if (selection.kind === "equipment") {
      const items = layout.equipment.filter((e) => idSet.has(e.id)).map((e) => ({ ...e }));
      if (items.length > 0) set({ clipboard: { kind: "equipment", items } });
    }
  },

  cutSelected: () => {
    get().copySelected();
    get().deleteSelected();
  },

  pasteClipboard: (planX, planY) => {
    const { clipboard, layout } = get();
    if (!clipboard || !layout || clipboard.items.length === 0) return;
    const newIds: string[] = [];

    get().commitLayoutEdit(`Paste ${clipboard.kind}`, (draft) => {
      if (clipboard.kind === "room") {
        const anchor = clipboard.items[0];
        const dx = planX !== undefined ? Math.round(planX * 2) / 2 - anchor.x : 2.0;
        const dy = planY !== undefined ? Math.round(planY * 2) / 2 - anchor.y : 2.0;
        for (const orig of clipboard.items) {
          const id = `rm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          newIds.push(id);
          draft.rooms.push({
            ...orig,
            id,
            name: `${orig.name} (Copy)`,
            x: orig.x + dx,
            y: orig.y + dy,
            connectedRoomIds: [],
          });
        }
      } else {
        const anchor = clipboard.items[0];
        const dx = planX !== undefined ? Math.round(planX * 2) / 2 - anchor.x : 1.0;
        const dy = planY !== undefined ? Math.round(planY * 2) / 2 - anchor.y : 1.0;
        for (const orig of clipboard.items) {
          const id = `eq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          newIds.push(id);
          const nextEq: Equipment = {
            ...orig,
            id,
            name: `${orig.name} (Copy)`,
            x: orig.x + dx,
            y: orig.y + dy,
          };
          const room = draft.rooms.find((r) => r.id === nextEq.roomId);
          if (room && !nextEq.allowOutsideRoom) {
            const clamped = clampEquipmentToRoom(nextEq, room);
            nextEq.x = clamped.x;
            nextEq.y = clamped.y;
          }
          draft.equipment.push(nextEq);
        }
      }
      return draft;
    });

    if (newIds.length > 0) {
      set({ selection: { kind: clipboard.kind, ids: newIds } });
    }
  },

  rotateSelected: (deltaDeg) => {
    const { selection } = get();
    if (!selection || selection.ids.length === 0) return;
    const idSet = new Set(selection.ids);
    get().commitLayoutEdit("Rotate Selection", (draft) => {
      if (selection.kind === "room") {
        for (const r of draft.rooms) {
          if (idSet.has(r.id)) r.rotation = (r.rotation + deltaDeg) % 360;
        }
      } else if (selection.kind === "equipment") {
        for (const e of draft.equipment) {
          if (idSet.has(e.id)) e.rotation = (e.rotation + deltaDeg) % 360;
        }
      }
      return draft;
    });
  },

  addEquipment: (category, roomId, x, y) => {
    const spec = EQUIPMENT_LIBRARY[category];
    const id = `eq-${Date.now().toString(36)}`;
    get().commitLayoutEdit(`Add ${spec.label}`, (draft) => {
      const room = draft.rooms.find((r) => r.id === roomId);
      if (!room) return draft;
      const candidate: Equipment = {
        id,
        name: `${spec.label} ${draft.equipment.length + 1}`,
        category,
        roomId,
        x: x ?? room.x + Math.max(0.2, (room.length - spec.defaultLength) / 2),
        y: y ?? room.y + Math.max(0.2, (room.width - spec.defaultWidth) / 2),
        length: spec.defaultLength,
        width: spec.defaultWidth,
        height: spec.defaultHeight,
        rotation: 0,
        maintenanceClearance: spec.maintenanceClearance,
        operatorClearance: spec.operatorClearance,
        allowOutsideRoom: false,
      };
      const clamped = clampEquipmentToRoom(candidate, room);
      candidate.x = clamped.x;
      candidate.y = clamped.y;
      draft.equipment.push(candidate);
      return draft;
    });
    set({ selection: { kind: "equipment", ids: [id] } });
  },

  updateEquipment: (id, patch) => {
    get().commitLayoutEdit("Update Equipment", (draft) => {
      const idx = draft.equipment.findIndex((e) => e.id === id);
      if (idx === -1) return draft;
      const updated = { ...draft.equipment[idx], ...patch };
      const room = draft.rooms.find((r) => r.id === updated.roomId);
      if (room && !updated.allowOutsideRoom) {
        const clamped = clampEquipmentToRoom(updated, room);
        updated.x = clamped.x;
        updated.y = clamped.y;
      }
      draft.equipment[idx] = updated;
      return draft;
    });
  },

  addDoor: (door) => {
    const id = `dr-${Date.now().toString(36)}`;
    get().commitLayoutEdit("Add Door", (draft) => {
      draft.doors.push({ ...door, id });
      if (door.connectedRoomId) {
        draft.connections.push({
          id: `cn-${Date.now().toString(36)}`,
          fromRoomId: door.roomId,
          toRoomId: door.connectedRoomId,
          connectionType: "door",
        });
      }
      return draft;
    });
    set({ selection: { kind: "door", ids: [id] }, activeTool: "select" });
  },

  updateDoor: (id, patch) => {
    get().commitLayoutEdit("Update Door", (draft) => {
      const idx = draft.doors.findIndex((d) => d.id === id);
      if (idx === -1) return draft;
      draft.doors[idx] = { ...draft.doors[idx], ...patch };
      return draft;
    });
  },

  addFlowRoute: (route) => {
    const id = `fl-${Date.now().toString(36)}`;
    get().commitLayoutEdit(`Add ${route.type} flow`, (draft) => {
      draft.flowRoutes.push({ ...route, id });
      return draft;
    });
    set({ selection: { kind: "flow", ids: [id] }, activeTool: "select" });
  },

  updatePressureRule: (rule) => {
    get().commitLayoutEdit("Update Pressure Rules", (draft) => {
      const idx = draft.pressureRules.findIndex((r) => r.id === rule.id);
      if (idx >= 0) {
        draft.pressureRules[idx] = rule;
      } else {
        draft.pressureRules.push(rule);
      }
      return draft;
    });
  },

  toggleAllowRoomOverlap: () => {
    get().commitLayoutEdit("Toggle Room Overlap Policy", (draft) => {
      draft.allowRoomOverlap = !draft.allowRoomOverlap;
      return draft;
    });
  },

  applyAILayout: (nextLayout, label = "AI Copilot Layout") => {
    const before = get().layout;
    const after = cloneLayout(nextLayout);
    if (before) {
      set((state) => ({
        layout: after,
        undoStack: [...state.undoStack.slice(-49), { label, before, after }],
        redoStack: [],
        selection: null,
        saveStatus: "saved",
      }));
    } else {
      set({
        layout: after,
        undoStack: [],
        redoStack: [],
        selection: null,
        saveStatus: "saved",
      });
    }
    void get().refreshSummaries();
  },

  applyAIAlternatives: (alts) => {
    if (alts.length === 0) return;
    const before = get().layout;
    const first = cloneLayout(alts[0]);
    set((state) => ({
      alternatives: alts,
      layout: first,
      undoStack: before
        ? [...state.undoStack.slice(-49), { label: "AI Alternatives", before, after: first }]
        : [],
      redoStack: [],
      selection: null,
      saveStatus: "saved",
    }));
    void get().refreshSummaries();
  },

  setSelection: (selection) => set({ selection }),
  setHighlightedFromCompliance: (rooms, equipment, flows) =>
    set({ highlightedIds: { rooms, equipment, flows } }),
  setViewLayoutMode: (viewLayoutMode) => {
    if (typeof window !== "undefined") localStorage.setItem("pl_view_mode", viewLayoutMode);
    set({ viewLayoutMode });
  },
  setViewMode3D: (viewMode3D) => set({ viewMode3D }),
  updateViewer3DSettings: (patch) =>
    set((s) => ({ viewer3DSettings: { ...s.viewer3DSettings, ...patch } })),
  triggerCameraPreset3D: (cameraPreset3D) =>
    set((s) => ({ cameraPreset3D, cameraTrigger: s.cameraTrigger + 1 })),
  setActiveTool: (activeTool) => set({ activeTool }),
  setPendingRoomType: (pendingRoomType) => set({ pendingRoomType }),
  setDisplayUnit: (displayUnit) => set({ displayUnit }),
  setGridSpacingM: (gridSpacingM) => set({ gridSpacingM }),
  setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setShowClearances: (showClearances) => set({ showClearances }),
  setShowAdjacency: (showAdjacency) => set({ showAdjacency }),
  setFlowFilter: (flowFilter) => set({ flowFilter }),
  setZoningOverlay: (zoningOverlay) => set({ zoningOverlay }),
  setZoom2D: (zoom2D) => set({ zoom2D: Math.min(100, Math.max(6, zoom2D)) }),
  setPan2D: (pan2D) => set({ pan2D }),
  setCursorMeters: (cursorMeters) => set({ cursorMeters }),
  triggerFit2D: () => set((s) => ({ fitTrigger2D: s.fitTrigger2D + 1 })),
  clearBackendError: () => set({ backendError: null }),
}));
