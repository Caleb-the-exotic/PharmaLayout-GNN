import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, FolderOpen, Layers, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import * as api from "../../api/client";
import { DEFAULT_PRESSURE_RULE } from "../../config/pharmaConfig";
import { useLayoutStore } from "../../store/useLayoutStore";
import type { CanonicalLayout, LayoutSummary } from "../../types/layout";
import {
  NewDesignWizardModal,
  type WizardGenerationPayload,
} from "../NewDesignWizardModal";

interface LaunchWorkspaceModalProps {
  open: boolean;
  onClose: () => void;
  onEnterWorkspace: () => void;
}

interface ProjectGroup {
  groupKey: string;
  title: string;
  items: LayoutSummary[];
}

export const LaunchWorkspaceModal: React.FC<LaunchWorkspaceModalProps> = ({
  open,
  onClose,
  onEnterWorkspace,
}) => {
  const loadLayoutById = useLayoutStore((s) => s.loadLayoutById);
  const generateNewAlternatives = useLayoutStore((s) => s.generateNewAlternatives);
  const importCanonicalLayout = useLayoutStore((s) => s.importCanonicalLayout);

  const [summaries, setSummaries] = useState<LayoutSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newProjectName, setNewProjectName] = useState("New Pharmaceutical Facility");
  const [showNewForm, setShowNewForm] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);

  const [editingGroupKey, setEditingGroupKey] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const refreshList = async () => {
    const list = await api.listLayouts();
    setSummaries(list);
  };

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    setEditingGroupKey(null);
    void refreshList()
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load layouts"))
      .finally(() => setLoading(false));
  }, [open]);

  const projectGroups = useMemo<ProjectGroup[]>(() => {
    const byGroup = new Map<string, LayoutSummary[]>();
    for (const s of summaries) {
      const key = s.alternativeGroup ?? s.id;
      const arr = byGroup.get(key) ?? [];
      arr.push(s);
      byGroup.set(key, arr);
    }

    const groups: ProjectGroup[] = [];
    const seenTitles = new Set<string>();
    for (const [key, items] of byGroup.entries()) {
      const sorted = [...items].sort((a, b) =>
        (a.alternativeLabel ?? "Z").localeCompare(b.alternativeLabel ?? "Z")
      );
      const rawTitle = sorted[0]?.name ?? "Untitled Facility";
      const cleanTitle = rawTitle.replace(/\s*—\s*Alt\s+[ABC]\s*\([^)]+\)\s*$/i, "");
      const norm = cleanTitle.trim().toLowerCase();
      if (seenTitles.has(norm)) continue;
      seenTitles.add(norm);
      groups.push({
        groupKey: key,
        title: cleanTitle,
        items: sorted,
      });
    }
    return groups;
  }, [summaries]);

  if (!open) return null;

  const handleOpenExisting = async (layoutId: string) => {
    setBusy(true);
    setError(null);
    try {
      await loadLayoutById(layoutId);
      onClose();
      onEnterWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open layout");
    } finally {
      setBusy(false);
    }
  };

  const handleRenameGroup = async (group: ProjectGroup) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      for (const item of group.items) {
        const full = await api.getLayout(item.id);
        const suffixMatch = full.name.match(/\s*(—\s*Alt\s+[ABC]\s*\([^)]+\))\s*$/i);
        const updatedName = suffixMatch ? `${trimmed} ${suffixMatch[1]}` : trimmed;
        await api.saveLayout({ ...full, name: updatedName });
      }
      await refreshList();
      setEditingGroupKey(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename layout");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGroup = async (group: ProjectGroup) => {
    if (!window.confirm(`Delete "${group.title}" and its ${group.items.length} layout(s)?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      for (const item of group.items) {
        await api.deleteLayout(item.id);
      }
      await refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete layout");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNew = async (mode: "blank" | "generate3") => {
    const title = newProjectName.trim() || "New Pharmaceutical Facility";
    setBusy(true);
    setError(null);
    try {
      if (mode === "generate3") {
        await generateNewAlternatives(title, 3);
      } else {
        const blank: CanonicalLayout = {
          id: `layout-${Date.now().toString(36)}`,
          name: title,
          alternativeLabel: null,
          alternativeGroup: null,
          isPreferred: false,
          units: "m",
          coordinateSystem: "2D_plan_x_right_y_down_3D_y_up",
          allowRoomOverlap: false,
          rooms: [],
          equipment: [],
          doors: [],
          connections: [],
          flowRoutes: [],
          pressureRules: [DEFAULT_PRESSURE_RULE],
        };
        await importCanonicalLayout(blank);
      }
      onClose();
      onEnterWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create layout");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#142D50]/50 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="launch-modal-title"
    >
      <div className="bg-[#FFFFFF] border border-[#DCE6F0] rounded-2xl max-w-2xl w-full max-h-[82vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#DCE6F0] flex items-center justify-between">
          <div>
            <h2 id="launch-modal-title" className="text-base font-bold text-[#142D50]">
              Open Facility Project or Create New Layout
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Open or rename an existing project, or create a new layout.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close launcher"
            className="p-1.5 rounded-lg hover:bg-[#F0F6FC] text-[#64748B] hover:text-[#142D50]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#F4F7FB]">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* New Layout Action / Form */}
          <div className="rounded-xl bg-[#FFFFFF] border border-[#DCE6F0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#EAF4FF] border border-[#D5E9FA] flex items-center justify-center">
                  <Plus className="w-4 h-4 text-[#2585D8]" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#142D50]">New Layout</div>
                  <div className="text-[11px] text-[#64748B]">
                    Start a blank canvas or synthesize 3 GNN alternatives for a new project
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-[#EAF4FF] hover:bg-[#D5E9FA] text-[#2585D8] text-xs font-semibold transition"
              >
                Create New
              </button>
            </div>

            {showNewForm && (
              <div className="pt-3 border-t border-[#DCE6F0] space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#172B45]">Project / Facility Name</span>
                  <input
                    type="text"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="e.g. Sterile Vial Manufacturing Plant"
                    className="mt-1 w-full px-3 py-2 rounded-lg bg-[#F4F7FB] border border-[#DCE6F0] text-xs text-[#172B45] focus:bg-[#FFFFFF] focus:border-[#2585D8] focus:outline-none"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateNew("generate3")}
                    className="px-4 py-2 rounded-lg bg-[#2585D8] hover:bg-[#1D416B] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Generate 3 Alternatives &amp; Open
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateNew("blank")}
                    className="px-4 py-2 rounded-lg bg-[#FFFFFF] hover:bg-[#F0F6FC] border border-[#DCE6F0] text-[#142D50] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#2585D8]" />
                    Start Blank Canvas
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Existing Projects */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              <FolderOpen className="w-3.5 h-3.5 text-[#2585D8]" />
              Existing Facility Layouts
            </div>

            {loading ? (
              <div className="p-6 text-center text-xs text-[#64748B] bg-[#FFFFFF] rounded-xl border border-[#DCE6F0]">
                Loading saved facility projects...
              </div>
            ) : projectGroups.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B] bg-[#FFFFFF] rounded-xl border border-[#DCE6F0]">
                No saved layouts yet. Create a new layout above to begin.
              </div>
            ) : (
              projectGroups.map((group) => {
                const isEditing = editingGroupKey === group.groupKey;
                return (
                  <div
                    key={group.groupKey}
                    className="rounded-xl bg-[#FFFFFF] border border-[#DCE6F0] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") void handleRenameGroup(group);
                                if (e.key === "Escape") setEditingGroupKey(null);
                              }}
                              aria-label="Rename facility layout"
                              className="flex-1 px-2.5 py-1 rounded-md bg-[#F4F7FB] border border-[#2585D8] text-xs font-semibold text-[#142D50] focus:bg-[#FFFFFF] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRenameGroup(group)}
                              title="Save name"
                              aria-label="Save layout name"
                              className="p-1.5 rounded-md bg-[#2585D8] text-white hover:bg-[#1D416B]"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingGroupKey(null)}
                              title="Cancel rename"
                              aria-label="Cancel rename"
                              className="p-1.5 rounded-md border border-[#DCE6F0] text-[#64748B] hover:bg-[#F0F6FC]"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <div className="text-sm font-bold text-[#142D50] truncate">
                              {group.title}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGroupKey(group.groupKey);
                                setEditingName(group.title);
                              }}
                              title="Rename layout"
                              aria-label={`Rename ${group.title}`}
                              className="p-1 rounded-md text-[#64748B] hover:text-[#2585D8] hover:bg-[#EAF4FF] transition shrink-0"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteGroup(group)}
                              title="Delete layout"
                              aria-label={`Delete ${group.title}`}
                              className="p-1 rounded-md text-[#64748B] hover:text-red-600 hover:bg-red-50 transition shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          {group.items.length}{" "}
                          {group.items.length === 1 ? "layout" : "alternative layouts"} in project
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleOpenExisting(group.items[0].id)}
                        className="px-3 py-1.5 rounded-lg bg-[#142D50] hover:bg-[#1D416B] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition shrink-0"
                      >
                        Open
                        <ArrowRight className="w-3.5 h-3.5 text-[#36C5E8]" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <NewDesignWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onGenerate={(payload: WizardGenerationPayload) => {
          sessionStorage.setItem("pl_pending_wizard_payload", JSON.stringify(payload));
          setWizardOpen(false);
          setShowNewForm(false);
          onClose();
          onEnterWorkspace();
        }}
      />
    </div>
  );
};
