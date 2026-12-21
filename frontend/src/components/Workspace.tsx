import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import * as aiClient from "../api/aiClient";
import { AICopilotPanel } from "./AICopilotPanel";
import { CompareModal } from "./CompareModal";
import { CompliancePanel } from "./CompliancePanel";
import { Editor2D } from "./Editor2D";
import { EquipmentPalette } from "./EquipmentPalette";
import {
  NewDesignWizardModal,
  type WizardGenerationPayload,
} from "./NewDesignWizardModal";
import { PropertiesPanel } from "./PropertiesPanel";
import { StatusBar } from "./StatusBar";
import { Toolbar } from "./Toolbar";
import { Viewer3D } from "./Viewer3D";
import { useLayoutStore } from "../store/useLayoutStore";
import type { CopilotResponse } from "../types/ai";

interface WorkspaceProps {
  onNavigateHome: () => void;
}

export const Workspace: React.FC<WorkspaceProps> = ({ onNavigateHome }) => {
  const initialize = useLayoutStore((s) => s.initialize);
  const layout = useLayoutStore((s) => s.layout);
  const viewLayoutMode = useLayoutStore((s) => s.viewLayoutMode);
  const isLoading = useLayoutStore((s) => s.isLoading);
  const backendError = useLayoutStore((s) => s.backendError);
  const clearBackendError = useLayoutStore((s) => s.clearBackendError);

  const undo = useLayoutStore((s) => s.undo);
  const redo = useLayoutStore((s) => s.redo);
  const deleteSelected = useLayoutStore((s) => s.deleteSelected);
  const copySelected = useLayoutStore((s) => s.copySelected);
  const cutSelected = useLayoutStore((s) => s.cutSelected);
  const pasteClipboard = useLayoutStore((s) => s.pasteClipboard);
  const setActiveTool = useLayoutStore((s) => s.setActiveTool);
  const saveCurrentLayout = useLayoutStore((s) => s.saveCurrentLayout);

  const [rightTab, setRightTab] = useState<"properties" | "compliance">("properties");
  const [compareOpen, setCompareOpen] = useState(false);
  const [aiCopilotOpen, setAiCopilotOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [pendingSummary, setPendingSummary] = useState<CopilotResponse | null>(null);
  const [toast, setToast] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const applyAILayout = useLayoutStore((s) => s.applyAILayout);

  const handleWizardGenerate = async (payload: WizardGenerationPayload) => {
    setToast({
      kind: "info",
      text: `Generating 2D cleanroom inside ${payload.facilityLength}m × ${payload.facilityWidth}m...`,
    });
    try {
      const groqKey = localStorage.getItem("pl_groq_api_key")?.trim() || null;
      const groqModel = localStorage.getItem("pl_groq_model") || "llama-3.1-8b-instant";
      const jobId = await aiClient.startCopilotJob(
        payload.prompt,
        null,
        null,
        groqKey,
        groqModel,
        {
          length: payload.facilityLength,
          width: payload.facilityWidth,
          height: payload.facilityHeight,
        }
      );
      for (let i = 0; i < 450; i += 1) {
        const status = await aiClient.getCopilotJobStatus(jobId);
        if (status.status === "failed") {
          throw new Error(status.error || "Facility layout generation failed.");
        }
        if (status.status === "completed" && status.result?.layout) {
          applyAILayout(
            status.result.layout,
            `Wizard: ${payload.facilityLength}x${payload.facilityWidth}m`
          );
          setPendingSummary(status.result);
          setAiCopilotOpen(true);
          setToast({
            kind: "info",
            text: `Generated "${status.result.layout.name}" (${status.result.layout.rooms.length} rooms) inside ${payload.facilityLength}m × ${payload.facilityWidth}m.`,
          });
          return;
        }
        await new Promise((r) => setTimeout(r, 140));
      }
      throw new Error("Timed out waiting for facility generation job.");
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to generate facility layout.",
      });
    }
  };

  const [leftCollapsed, setLeftCollapsed] = useState<boolean>(
    () => localStorage.getItem("pl_left_collapsed") === "true"
  );
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(
    () => localStorage.getItem("pl_right_collapsed") === "true"
  );
  const [rightWidth, setRightWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem("pl_right_width"));
    return Number.isFinite(saved) && saved >= 260 && saved <= 480 ? saved : 320;
  });
  const [splitPercent, setSplitPercent] = useState<number>(() => {
    const saved = Number(localStorage.getItem("pl_split_pct"));
    return Number.isFinite(saved) && saved >= 25 && saved <= 75 ? saved : 50;
  });
  const [isFullscreen3D, setIsFullscreen3D] = useState(false);

  useEffect(() => {
    const rawPending = sessionStorage.getItem("pl_pending_wizard_payload");
    if (rawPending) {
      sessionStorage.removeItem("pl_pending_wizard_payload");
      try {
        const parsed = JSON.parse(rawPending) as WizardGenerationPayload;
        if (parsed && parsed.prompt && parsed.facilityLength && parsed.facilityWidth) {
          void handleWizardGenerate(parsed);
          return;
        }
      } catch {
        // ignore malformed session payload
      }
    }
    if (!layout) {
      void initialize();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialize]);

  useEffect(() => {
    localStorage.setItem("pl_left_collapsed", String(leftCollapsed));
  }, [leftCollapsed]);

  useEffect(() => {
    localStorage.setItem("pl_right_collapsed", String(rightCollapsed));
  }, [rightCollapsed]);

  useEffect(() => {
    localStorage.setItem("pl_right_width", String(rightWidth));
  }, [rightWidth]);

  useEffect(() => {
    localStorage.setItem("pl_split_pct", String(splitPercent));
  }, [splitPercent]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";
      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveCurrentLayout();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        e.preventDefault();
        copySelected();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x") {
        e.preventDefault();
        cutSelected();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        deleteSelected();
        return;
      }
      if (e.key === "Escape" && isFullscreen3D) {
        setIsFullscreen3D(false);
        return;
      }
      if (e.key.toLowerCase() === "v") setActiveTool("select");
      if (e.key.toLowerCase() === "h") setActiveTool("pan");
      if (e.key.toLowerCase() === "r") setActiveTool("add_room");
      if (e.key.toLowerCase() === "d") setActiveTool("add_door");
      if (e.key.toLowerCase() === "m") setActiveTool("measure");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, deleteSelected, copySelected, cutSelected, pasteClipboard, setActiveTool, saveCurrentLayout, isFullscreen3D]);

  const startSplitResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const parent = e.currentTarget.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();

    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.min(75, Math.max(25, Math.round(pct))));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startRightResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;

    const onMove = (ev: MouseEvent) => {
      const next = startW + (startX - ev.clientX);
      setRightWidth(Math.min(480, Math.max(260, next)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#F4F7FB] text-[#172B45] overflow-hidden select-none">
      {!isFullscreen3D && (
        <Toolbar
          onNavigateHome={onNavigateHome}
          onOpenCompare={() => setCompareOpen(true)}
          onOpenNewDesign={() => setWizardOpen(true)}
          aiCopilotOpen={aiCopilotOpen}
          onToggleCopilot={() => setAiCopilotOpen((v) => !v)}
          onNotifyError={(text) => setToast({ kind: "error", text })}
          onNotifyInfo={(text) => setToast({ kind: "info", text })}
        />
      )}

      {/* Backend Error or Action Notification Banner */}
      {!isFullscreen3D && (backendError || toast) && (
        <div
          className={`px-3 py-1.5 text-xs flex items-center justify-between border-b ${
            backendError || toast?.kind === "error"
              ? "bg-red-50 border-red-200 text-red-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {backendError || toast?.kind === "error" ? (
              <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            )}
            {backendError ?? toast?.text}
          </span>
          <button
            type="button"
            onClick={() => {
              clearBackendError();
              setToast(null);
            }}
            aria-label="Dismiss message"
            className="p-0.5 hover:opacity-75"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {!isFullscreen3D && (
          <EquipmentPalette
            collapsed={leftCollapsed}
            onToggleCollapse={() => setLeftCollapsed((v) => !v)}
          />
        )}

        {/* Central 2D / 3D Canvas Area */}
        <main className="flex-1 flex min-w-0 min-h-0 relative">
          {isLoading && (
            <div className="absolute inset-0 z-30 bg-[#F4F7FB]/80 flex items-center justify-center text-xs font-medium text-[#142D50]">
              Loading layout workspace...
            </div>
          )}

          {isFullscreen3D ? (
            <Viewer3D
              isFullscreen
              onToggleFullscreen={() => setIsFullscreen3D(false)}
            />
          ) : viewLayoutMode === "split" ? (
            <>
              <div style={{ width: `${splitPercent}%` }} className="flex min-w-0 min-h-0">
                <Editor2D />
              </div>
              <div
                onMouseDown={startSplitResize}
                title="Drag to resize 2D / 3D split"
                className="w-1.5 bg-[#DCE6F0] hover:bg-[#2585D8] cursor-col-resize shrink-0 transition-colors"
              />
              <div style={{ width: `${100 - splitPercent}%` }} className="flex min-w-0 min-h-0">
                <Viewer3D onToggleFullscreen={() => setIsFullscreen3D(true)} />
              </div>
            </>
          ) : viewLayoutMode === "2d" ? (
            <Editor2D />
          ) : (
            <Viewer3D onToggleFullscreen={() => setIsFullscreen3D(true)} />
          )}
        </main>

        {/* Right-Hand Properties + Compliance Panel */}
        {!isFullscreen3D &&
          (rightCollapsed ? (
            <div className="w-10 bg-[#FFFFFF] border-l border-[#DCE6F0] flex flex-col items-center py-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setRightCollapsed(false)}
                title="Expand Properties & Compliance Panel"
                aria-label="Expand Properties and Compliance Panel"
                className="p-1.5 rounded-md hover:bg-[#F0F6FC] text-[#142D50]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <div
                onMouseDown={startRightResize}
                title="Drag to resize properties panel"
                className="w-1 bg-[#DCE6F0] hover:bg-[#2585D8] cursor-col-resize shrink-0 transition-colors"
              />
              <aside
                style={{ width: `${rightWidth}px` }}
                aria-label="Properties and Compliance Panel"
                className="bg-[#FFFFFF] border-l border-[#DCE6F0] flex flex-col shrink-0 min-h-0"
              >
                <div className="flex items-center border-b border-[#DCE6F0] text-xs font-semibold shrink-0">
                  <button
                    type="button"
                    onClick={() => setRightTab("properties")}
                    className={`flex-1 py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition ${
                      rightTab === "properties"
                        ? "border-[#2585D8] text-[#2585D8] bg-[#EAF4FF]/60"
                        : "border-transparent text-[#64748B] hover:text-[#142D50] hover:bg-[#F0F6FC]"
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Properties
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab("compliance")}
                    className={`flex-1 py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition ${
                      rightTab === "compliance"
                        ? "border-[#2585D8] text-[#2585D8] bg-[#EAF4FF]/60"
                        : "border-transparent text-[#64748B] hover:text-[#142D50] hover:bg-[#F0F6FC]"
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Compliance
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightCollapsed(true)}
                    title="Collapse Properties Panel"
                    aria-label="Collapse Properties Panel"
                    className="px-2 py-2.5 text-[#64748B] hover:text-[#142D50] hover:bg-[#F0F6FC]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto">
                  {rightTab === "properties" ? <PropertiesPanel /> : <CompliancePanel />}
                </div>
              </aside>
            </>
          ))}
      </div>

      {!isFullscreen3D && <StatusBar />}

      <CompareModal open={compareOpen} onClose={() => setCompareOpen(false)} />

      <NewDesignWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onGenerate={(payload) => {
          void handleWizardGenerate(payload);
        }}
      />

      <AICopilotPanel
        open={aiCopilotOpen}
        onClose={() => setAiCopilotOpen(false)}
        onOpenCompare={() => setCompareOpen(true)}
        pendingSummary={pendingSummary}
        onConsumePendingSummary={() => setPendingSummary(null)}
      />
    </div>
  );
};
