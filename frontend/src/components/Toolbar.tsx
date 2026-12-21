import React, { useRef, useState } from "react";
import {
  Columns2,
  Copy,
  DoorOpen,
  Download,
  GitCompare,
  Grid3X3,
  Hand,
  Home,
  Magnet,
  MousePointer,
  PlusSquare,
  Redo2,
  RotateCcw,
  Route,
  Ruler,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import { exportIfcFile } from "../api/client";
import { useLayoutStore } from "../store/useLayoutStore";
import type { EditorTool, FlowLayerFilter, ViewLayoutMode } from "../types/layout";
import { adaptToCanonicalLayout } from "../utils/adapter";
import {
  downloadBlob,
  exportLayoutAsJson,
  exportLayoutAsPng,
  exportLayoutAsSvg,
} from "../utils/exportUtils";

interface ToolbarProps {
  onNavigateHome: () => void;
  onOpenCompare: () => void;
  onOpenNewDesign: () => void;
  aiCopilotOpen: boolean;
  onToggleCopilot: () => void;
  onNotifyError: (msg: string) => void;
  onNotifyInfo: (msg: string) => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  onNavigateHome,
  onOpenCompare,
  onOpenNewDesign,
  aiCopilotOpen,
  onToggleCopilot,
  onNotifyError,
  onNotifyInfo,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const layout = useLayoutStore((s) => s.layout);
  const alternatives = useLayoutStore((s) => s.alternatives);
  const undoStack = useLayoutStore((s) => s.undoStack);
  const redoStack = useLayoutStore((s) => s.redoStack);
  const viewLayoutMode = useLayoutStore((s) => s.viewLayoutMode);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const displayUnit = useLayoutStore((s) => s.displayUnit);
  const showGrid = useLayoutStore((s) => s.showGrid);
  const snapToGrid = useLayoutStore((s) => s.snapToGrid);
  const showClearances = useLayoutStore((s) => s.showClearances);
  const showAdjacency = useLayoutStore((s) => s.showAdjacency);
  const flowFilter = useLayoutStore((s) => s.flowFilter);
  const zoningOverlay = useLayoutStore((s) => s.zoningOverlay);

  const loadLayoutById = useLayoutStore((s) => s.loadLayoutById);
  const saveCurrentLayout = useLayoutStore((s) => s.saveCurrentLayout);
  const saveAsNewLayout = useLayoutStore((s) => s.saveAsNewLayout);
  const duplicateCurrentLayout = useLayoutStore((s) => s.duplicateCurrentLayout);
  const resetCurrentLayout = useLayoutStore((s) => s.resetCurrentLayout);
  const deleteLayoutById = useLayoutStore((s) => s.deleteLayoutById);
  const importCanonicalLayout = useLayoutStore((s) => s.importCanonicalLayout);
  const undo = useLayoutStore((s) => s.undo);
  const redo = useLayoutStore((s) => s.redo);
  const setViewLayoutMode = useLayoutStore((s) => s.setViewLayoutMode);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const setDisplayUnit = useLayoutStore((s) => s.setDisplayUnit);
  const setShowGrid = useLayoutStore((s) => s.setShowGrid);
  const setSnapToGrid = useLayoutStore((s) => s.setSnapToGrid);
  const setShowClearances = useLayoutStore((s) => s.setShowClearances);
  const setShowAdjacency = useLayoutStore((s) => s.setShowAdjacency);
  const setFlowFilter = useLayoutStore((s) => s.setFlowFilter);
  const setZoningOverlay = useLayoutStore((s) => s.setZoningOverlay);

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as unknown;
      const canonical = adaptToCanonicalLayout(raw);
      await importCanonicalLayout(canonical);
      onNotifyInfo(`Imported "${canonical.name}"`);
    } catch (err) {
      onNotifyError(err instanceof Error ? err.message : "Invalid layout JSON");
    } finally {
      e.target.value = "";
    }
  };

  const handleExportIfc = async () => {
    if (!layout) return;
    setExportMenuOpen(false);
    try {
      const { blob, filename, verification } = await exportIfcFile(layout.id);
      downloadBlob(blob, filename);
      const spaces = verification?.spaces ?? "?";
      onNotifyInfo(`IFC4 exported & verified (${spaces} IfcSpace entities).`);
    } catch (err) {
      onNotifyError(err instanceof Error ? err.message : "IFC export failed");
    }
  };

  const tools: { id: EditorTool; label: string; icon: React.ReactNode }[] = [
    { id: "select", label: "Select (V)", icon: <MousePointer className="w-3.5 h-3.5" /> },
    { id: "pan", label: "Pan (H)", icon: <Hand className="w-3.5 h-3.5" /> },
    { id: "add_room", label: "Add Room (R)", icon: <PlusSquare className="w-3.5 h-3.5" /> },
    { id: "add_door", label: "Add Door (D)", icon: <DoorOpen className="w-3.5 h-3.5" /> },
    {
      id: "draw_material_flow",
      label: "Draw Material Flow",
      icon: <Route className="w-3.5 h-3.5 text-emerald-600" />,
    },
    {
      id: "draw_personnel_flow",
      label: "Draw Personnel Flow",
      icon: <Route className="w-3.5 h-3.5 text-[#2585D8]" />,
    },
    { id: "measure", label: "Measure (M)", icon: <Ruler className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="bg-[#FFFFFF] border-b border-[#DCE6F0] px-3 py-1.5 flex items-center justify-between gap-3 shrink-0 shadow-[0_1px_2px_rgba(20,45,80,0.04)]">
      {/* Left/Center Tool Groups */}
      <div className="flex-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
        {/* Group 1: Alternatives + File & History + 7 CAD Tools */}
        <div className="flex items-center gap-2.5 flex-wrap">

        {/* Alternatives A / B / C */}
        <div className="flex items-center gap-0.5 bg-[#F4F7FB] border border-[#DCE6F0] rounded-lg p-0.5">
          {alternatives.map((alt) => {
            const active = layout?.id === alt.id;
            return (
              <button
                key={alt.id}
                type="button"
                onClick={() => void loadLayoutById(alt.id)}
                title={alt.name}
                className={`px-2.5 h-6 rounded-md text-[11px] font-semibold transition ${
                  active
                    ? "bg-[#2585D8] text-white shadow-sm"
                    : "text-[#172B45] hover:bg-[#EAF4FF] hover:text-[#142D50]"
                }`}
              >
                {alt.alternativeLabel ? `Alt ${alt.alternativeLabel}` : "Main"}
                {alt.isPreferred ? " ★" : ""}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenCompare}
            title="Compare Alternatives"
            className="px-2 h-6 rounded-md text-[11px] font-medium text-[#172B45] hover:bg-[#EAF4FF] hover:text-[#2585D8] flex items-center gap-1 transition"
          >
            <GitCompare className="w-3 h-3 text-[#2585D8]" />
            Compare
          </button>
        </div>

        {/* File & History Actions */}
        <div className="flex items-center gap-0.5 border-l border-[#DCE6F0] pl-2.5">
          <button
            type="button"
            onClick={onOpenNewDesign}
            title="New Facility Design Wizard"
            className="px-2.5 h-7 rounded-md bg-[#EAF4FF] hover:bg-[#D5E9FA] border border-[#2585D8]/40 text-[11px] font-semibold text-[#142D50] flex items-center gap-1 transition mr-1"
          >
            <PlusSquare className="w-3.5 h-3.5 text-[#2585D8]" />
            New Design
          </button>
          <button
            type="button"
            onClick={() => void saveCurrentLayout()}
            title="Save (Ctrl+S)"
            aria-label="Save Layout"
            className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[#F0F6FC] text-[#142D50] transition"
          >
            <Save className="w-3.5 h-3.5 text-[#2585D8]" />
          </button>
          <button
            type="button"
            onClick={() => {
              const name = window.prompt("Save As new layout name:", `${layout?.name ?? "Layout"} v2`);
              if (name) void saveAsNewLayout(name);
            }}
            title="Save As..."
            className="px-2 h-7 rounded-md hover:bg-[#F0F6FC] text-[11px] font-medium text-[#172B45] transition"
          >
            Save As
          </button>
          <button
            type="button"
            onClick={() => void duplicateCurrentLayout()}
            title="Duplicate Layout"
            aria-label="Duplicate Layout"
            className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[#F0F6FC] text-[#142D50] transition"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Reset layout to original generated snapshot?")) {
                void resetCurrentLayout();
              }
            }}
            title="Reset to Generated"
            aria-label="Reset Layout"
            className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[#F0F6FC] text-[#142D50] transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (layout && window.confirm(`Delete layout "${layout.name}"?`)) {
                void deleteLayoutById(layout.id);
              }
            }}
            title="Delete Layout"
            aria-label="Delete Layout"
            className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-red-50 text-red-600 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-[#DCE6F0] mx-1" />

          <button
            type="button"
            onClick={undo}
            disabled={undoStack.length === 0}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[#F0F6FC] text-[#142D50] disabled:opacity-30 transition"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[#F0F6FC] text-[#142D50] disabled:opacity-30 transition"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-[#DCE6F0] mx-1" />

          {/* 7 CAD Tools adjacent to Undo/Redo */}
          <div className="flex items-center gap-0.5 bg-[#F4F7FB] border border-[#DCE6F0] rounded-lg p-0.5">
            {tools.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTool(t.id)}
                title={t.label}
                aria-label={t.label}
                className={`h-6 w-7 flex items-center justify-center rounded-md transition ${
                  activeTool === t.id
                    ? "bg-[#EAF4FF] text-[#2585D8] border border-[#D5E9FA] shadow-sm"
                    : "text-[#142D50] hover:bg-[#FFFFFF]"
                }`}
              >
                {t.icon}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Group 2: Layers, View Switcher, Import / Export */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={() => setShowGrid(!showGrid)}
          title="Toggle 2D Grid"
          aria-label="Toggle 2D Grid"
          className={`h-7 w-7 flex items-center justify-center rounded-md border transition ${
            showGrid
              ? "border-[#D5E9FA] bg-[#EAF4FF] text-[#2585D8]"
              : "border-[#DCE6F0] bg-white text-[#64748B] hover:bg-[#F0F6FC]"
          }`}
        >
          <Grid3X3 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setSnapToGrid(!snapToGrid)}
          title="Snap to Grid"
          aria-label="Snap to Grid"
          className={`h-7 w-7 flex items-center justify-center rounded-md border transition ${
            snapToGrid
              ? "border-[#D5E9FA] bg-[#EAF4FF] text-[#2585D8]"
              : "border-[#DCE6F0] bg-white text-[#64748B] hover:bg-[#F0F6FC]"
          }`}
        >
          <Magnet className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setShowClearances(!showClearances)}
          title="Toggle Equipment Clearance Envelopes"
          className={`px-2 h-7 rounded-md border text-[11px] font-medium transition ${
            showClearances
              ? "border-[#D5E9FA] bg-[#EAF4FF] text-[#2585D8]"
              : "border-[#DCE6F0] bg-white text-[#64748B] hover:bg-[#F0F6FC]"
          }`}
        >
          Clearances
        </button>

        <button
          type="button"
          onClick={() => setShowAdjacency(!showAdjacency)}
          title="Toggle Room Adjacency Edges"
          className={`px-2 h-7 rounded-md border text-[11px] font-medium transition ${
            showAdjacency
              ? "border-[#D5E9FA] bg-[#EAF4FF] text-[#2585D8]"
              : "border-[#DCE6F0] bg-white text-[#64748B] hover:bg-[#F0F6FC]"
          }`}
        >
          Adj
        </button>

        <select
          aria-label="Flow layer filter"
          value={flowFilter}
          onChange={(e) => setFlowFilter(e.target.value as FlowLayerFilter)}
          className="px-2 h-7 rounded-md bg-[#F4F7FB] border border-[#DCE6F0] text-[11px] font-medium text-[#172B45] focus:border-[#2585D8] focus:outline-none"
        >
          <option value="both">Flows: Both</option>
          <option value="material">Flows: Material</option>
          <option value="personnel">Flows: Personnel</option>
          <option value="none">Flows: Off</option>
        </select>

        <button
          type="button"
          onClick={() => setZoningOverlay(zoningOverlay === "iso" ? "pressure" : "iso")}
          title="Switch Zoning Overlay (ISO / Pressure)"
          className="px-2 h-7 rounded-md border border-[#DCE6F0] bg-[#F4F7FB] hover:bg-[#F0F6FC] text-[11px] font-medium text-[#172B45] transition"
        >
          Zone: {zoningOverlay === "iso" ? "ISO" : "Pa"}
        </button>

        <button
          type="button"
          onClick={() => setDisplayUnit(displayUnit === "m" ? "ft" : "m")}
          title="Toggle Units (metres / feet)"
          className="px-2 h-7 rounded-md border border-[#DCE6F0] bg-[#F4F7FB] hover:bg-[#F0F6FC] text-[11px] font-mono font-semibold text-[#142D50] transition"
        >
          {displayUnit}
        </button>

        {/* 2D / Split / 3D */}
        <div className="flex items-center gap-0.5 bg-[#F4F7FB] border border-[#DCE6F0] rounded-lg p-0.5 text-[11px]">
          {(
            [
              ["2d", "2D"],
              ["split", "Split"],
              ["3d", "3D"],
            ] as [ViewLayoutMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewLayoutMode(mode)}
              className={`px-2.5 h-6 rounded-md flex items-center gap-1 transition ${
                viewLayoutMode === mode
                  ? "bg-[#2585D8] text-white font-semibold shadow-sm"
                  : "text-[#172B45] hover:bg-[#EAF4FF]"
              }`}
            >
              {mode === "split" && <Columns2 className="w-3 h-3" />}
              {label}
            </button>
          ))}
        </div>

        {/* Import / Export */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void handleImportJson(e)}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Import JSON Layout"
          aria-label="Import JSON"
          className="px-2.5 h-7 rounded-md border border-[#DCE6F0] bg-[#FFFFFF] hover:bg-[#F0F6FC] text-[#142D50] text-[11px] font-semibold flex items-center gap-1.5 shadow-sm transition"
        >
          <Upload className="w-3.5 h-3.5 text-[#2585D8]" />
          <span>Import</span>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setExportMenuOpen((v) => !v)}
            className="px-2.5 h-7 rounded-md bg-[#142D50] hover:bg-[#1D416B] text-white text-[11px] font-semibold flex items-center gap-1.5 shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          {exportMenuOpen && layout && (
            <div className="absolute right-0 mt-1.5 w-44 bg-[#FFFFFF] border border-[#DCE6F0] rounded-lg shadow-xl z-50 py-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  exportLayoutAsJson(layout);
                  setExportMenuOpen(false);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC] text-[#172B45]"
              >
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  exportLayoutAsSvg(layout);
                  setExportMenuOpen(false);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC] text-[#172B45]"
              >
                Export SVG
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  void exportLayoutAsPng(layout).catch((err) =>
                    onNotifyError(err instanceof Error ? err.message : "PNG export failed")
                  );
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#F0F6FC] text-[#172B45]"
              >
                Export PNG
              </button>
              <button
                type="button"
                onClick={() => void handleExportIfc()}
                className="w-full text-left px-3 py-1.5 hover:bg-[#EAF4FF] text-[#2585D8] font-medium border-t border-[#DCE6F0]"
              >
                Export IFC4 (BIM)
              </button>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Pinned Rightmost Controls: Back to Home + Two-Line Full-Blue AI Copilot */}
      <div className="flex items-center gap-2 shrink-0 pl-2 border-l border-[#DCE6F0]">
        <button
          type="button"
          onClick={onNavigateHome}
          title="Back to Home"
          aria-label="Back to Home"
          className="px-4 py-1.5 min-w-[112px] rounded-lg border border-[#DCE6F0] bg-[#FFFFFF] hover:bg-[#F0F6FC] text-[#142D50] text-[11px] font-semibold flex items-center justify-center gap-2 shadow-sm transition leading-tight"
        >
          <Home className="w-3.5 h-3.5 text-[#2585D8] shrink-0" />
          <span className="text-left">
            Back to
            <br />
            Home
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleCopilot}
          title="Open PharmaLayout AI Copilot (Generate, Modify & Compare Alternatives)"
          aria-label="Open PharmaLayout AI Copilot"
          className={`px-5 py-1.5 min-w-[122px] rounded-lg text-[11px] font-bold flex items-center justify-center gap-2 border transition shadow-sm leading-tight text-white ${
            aiCopilotOpen
              ? "bg-[#142D50] border-[#142D50]"
              : "bg-[#2585D8] border-[#2585D8] hover:bg-[#1D416B]"
          }`}
        >
          <Sparkles className="w-4 h-4 text-white shrink-0" />
          <span className="text-left">
            AI
            <br />
            Copilot
          </span>
        </button>
      </div>
    </header>
  );
};
