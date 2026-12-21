import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  GitCompare,
  History,
  Key,
  Maximize2,
  Minimize2,
  Minus,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import * as aiClient from "../api/aiClient";
import { useLayoutStore } from "../store/useLayoutStore";
import type {
  AIConversation,
  AIMessageItem,
  CopilotResponse,
} from "../types/ai";
import { adaptToCanonicalLayout } from "../utils/adapter";

interface AICopilotPanelProps {
  open: boolean;
  onClose: () => void;
  onOpenCompare: () => void;
  pendingSummary?: CopilotResponse | null;
  onConsumePendingSummary?: () => void;
}

const PROMPT_SUGGESTIONS: { title: string; prompt: string }[] = [
  {
    title: "Dolo-650 & Paracetamol 500mg (Same API, Packaging Split)",
    prompt:
      "Design a plant for Dolo-650 and Paracetamol 500mg sharing upstream granulation and splitting only at packaging.",
  },
  {
    title: "Paracetamol Base → Heating/Coated vs. Cooling/Gel Cap",
    prompt:
      "Design a Paracetamol facility that branches into heating coated tablets and cooling gel caps with isolation.",
  },
  {
    title: "Multi-Format: Tablets, Liquid Bottles & Bandages",
    prompt:
      "Design a multi-format pharmaceutical plant for OSD tablets, liquid syrup bottles, and medicated bandages.",
  },
  {
    title: "Complete Facility Design",
    prompt:
      "Design a complete pharmaceutical manufacturing facility with raw material storage, dispensing, granulation, compression, coating, packaging and quality control.",
  },
  {
    title: "Generate 3 Alternatives",
    prompt:
      "Generate three alternative layouts (Alt A, Alt B, Alt C) for a pharmaceutical cleanroom facility and compare their spatial metrics.",
  },
  {
    title: "Cleanroom Planning",
    prompt:
      "Generate a cleanroom layout with ISO 5, ISO 7 and ISO 8 zones and appropriate airlock transitions.",
  },
  {
    title: "Equipment Arrangement",
    prompt:
      "Arrange the required pharmaceutical equipment inside the production rooms while respecting maintenance clearances.",
  },
  {
    title: "Pressure Zoning",
    prompt:
      "Generate a pressure cascade layout with appropriate personnel and material airlocks.",
  },
  {
    title: "Facility Optimization",
    prompt:
      "Optimize my current layout to reduce material travel distance and improve room adjacency.",
  },
  {
    title: "Layout Modification",
    prompt:
      "Increase the packaging room area and reposition the adjacent rooms while preserving the existing facility dimensions.",
  },
];

export const AICopilotPanel: React.FC<AICopilotPanelProps> = ({
  open,
  onClose,
  onOpenCompare,
  pendingSummary,
  onConsumePendingSummary,
}) => {
  const layout = useLayoutStore((s) => s.layout);
  const applyAILayout = useLayoutStore((s) => s.applyAILayout);
  const applyAIAlternatives = useLayoutStore((s) => s.applyAIAlternatives);
  const setViewLayoutMode = useLayoutStore((s) => s.setViewLayoutMode);
  const setZoningOverlay = useLayoutStore((s) => s.setZoningOverlay);
  const setFlowFilter = useLayoutStore((s) => s.setFlowFilter);
  const setViewMode3D = useLayoutStore((s) => s.setViewMode3D);
  const importCanonicalLayout = useLayoutStore((s) => s.importCanonicalLayout);

  const [windowMode, setWindowMode] = useState<"normal" | "expanded" | "fullscreen" | "minimized">("normal");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [messages, setMessages] = useState<AIMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [stageInfo, setStageInfo] = useState<{ index: number; label: string; stages: string[] } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedReports, setExpandedReports] = useState<Record<string, boolean>>({});
  const [groqOpen, setGroqOpen] = useState(false);
  const [groqApiKey, setGroqApiKey] = useState<string>(
    () => (typeof window !== "undefined" ? localStorage.getItem("pl_groq_api_key") ?? "" : "")
  );
  const [groqModel, setGroqModel] = useState<string>(
    () =>
      (typeof window !== "undefined" ? localStorage.getItem("pl_groq_model") : null) ??
      "llama-3.1-8b-instant"
  );
  const [groqEnvConfigured, setGroqEnvConfigured] = useState(false);

  const [promptPage, setPromptPage] = useState(0);
  const rotationTimerRef = useRef<number | null>(null);
  const totalPromptPages = Math.max(1, Math.ceil(PROMPT_SUGGESTIONS.length / 3));

  const startRotationTimer = () => {
    if (rotationTimerRef.current !== null) {
      window.clearInterval(rotationTimerRef.current);
    }
    rotationTimerRef.current = window.setInterval(() => {
      setPromptPage((p) => (p + 1) % totalPromptPages);
    }, 10000);
  };

  useEffect(() => {
    if (!open) return;
    startRotationTimer();
    return () => {
      if (rotationTimerRef.current !== null) {
        window.clearInterval(rotationTimerRef.current);
        rotationTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, totalPromptPages]);

  const handleRefreshPrompts = () => {
    setPromptPage((p) => (p + 1) % totalPromptPages);
    startRotationTimer();
  };

  const visiblePrompts = Array.from({ length: Math.min(3, PROMPT_SUGGESTIONS.length) }, (_, i) =>
    PROMPT_SUGGESTIONS[(promptPage * 3 + i) % PROMPT_SUGGESTIONS.length]
  );

  useEffect(() => {
    if (pendingSummary) {
      setConversationId(pendingSummary.conversation_id);
      setMessages([
        {
          id: pendingSummary.message_id || `wizard-sum-${Date.now()}`,
          role: "assistant",
          content: pendingSummary.assistant_text,
          payload: pendingSummary,
          created_at: new Date().toISOString(),
        },
      ]);
      onConsumePendingSummary?.();
    }
  }, [pendingSummary, onConsumePendingSummary]);

  const cancelledRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      void aiClient
        .listAIConversations()
        .then(setConversations)
        .catch(() => {});
      void aiClient
        .fetchAIStatus()
        .then((s) => setGroqEnvConfigured(s.groq_env_configured))
        .catch(() => {});
    }
  }, [open]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, stageInfo]);

  if (!open) return null;

  if (windowMode === "minimized") {
    return (
      <div className="fixed bottom-9 right-5 z-40">
        <button
          type="button"
          onClick={() => setWindowMode("normal")}
          className="px-4 py-2.5 rounded-full bg-[#142D50] hover:bg-[#1D416B] text-white shadow-xl border border-[#2585D8] flex items-center gap-2 text-xs font-semibold transition"
        >
          <Sparkles className="w-4 h-4 text-[#36C5E8]" />
          <span>PharmaLayout AI Copilot</span>
          {isGenerating && <span className="w-2 h-2 rounded-full bg-[#36C5E8] animate-pulse" />}
        </button>
      </div>
    );
  }

  const handleNewChat = () => {
    setConversationId(null);
    setMessages([]);
    setErrorMsg(null);
    setStageInfo(null);
    setHistoryOpen(false);
  };

  const handleSelectConversation = async (id: string) => {
    setErrorMsg(null);
    try {
      const conv = await aiClient.getAIConversation(id);
      setConversationId(conv.id);
      setMessages(conv.messages);
      setHistoryOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load conversation");
    }
  };

  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setErrorMsg(null);
    try {
      await aiClient.deleteAIConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (conversationId === id) handleNewChat();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete conversation");
    }
  };

  const handleStop = () => {
    cancelledRef.current = true;
    setIsGenerating(false);
    setStageInfo(null);
  };

  const submitPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isGenerating) return;

    setErrorMsg(null);
    setInput("");
    setIsGenerating(true);
    cancelledRef.current = false;

    const tempUserMsg: AIMessageItem = {
      id: `local-user-${Date.now()}`,
      role: "user",
      content: trimmed,
      payload: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const jobId = await aiClient.startCopilotJob(
        trimmed,
        conversationId,
        layout,
        groqApiKey.trim() || null,
        groqModel
      );

      const maxPolls = 450;
      let pollErrors = 0;
      let pollCount = 0;

      while (!cancelledRef.current) {
        pollCount += 1;
        if (pollCount > maxPolls) {
          throw new Error("AI generation timed out while waiting for the backend job.");
        }

        let status: Awaited<ReturnType<typeof aiClient.getCopilotJobStatus>>;
        try {
          status = await aiClient.getCopilotJobStatus(jobId);
          pollErrors = 0;
        } catch (pollErr) {
          pollErrors += 1;
          if (pollErrors >= 3) {
            throw pollErr;
          }
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }

        setStageInfo({
          index: status.stage_index,
          label: status.stage_label,
          stages: status.stages,
        });

        if (status.status === "failed") {
          throw new Error(status.error || "AI generation failed");
        }

        if (status.status === "completed" && status.result) {
          const res = status.result;
          setConversationId(res.conversation_id);
          const aiMsg: AIMessageItem = {
            id: res.message_id,
            role: "assistant",
            content: res.assistant_text,
            payload: res,
            created_at: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, aiMsg]);

          // Handle UI action or apply generated layout/alternatives automatically
          if (res.ui_action === "show_pressure") {
            setZoningOverlay("pressure");
            setViewMode3D("pressure");
          } else if (res.ui_action === "show_flows") {
            setFlowFilter("both");
          } else if (res.alternatives && res.alternatives.length > 0) {
            applyAIAlternatives(res.alternatives.map((a) => a.layout));
          } else if (res.layout) {
            applyAILayout(res.layout, `AI: ${trimmed.slice(0, 32)}`);
          }

          void aiClient.listAIConversations().then(setConversations).catch(() => {});
          break;
        }

        await new Promise((r) => setTimeout(r, 140));
      }
    } catch (err) {
      if (!cancelledRef.current) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to run AI Copilot");
      }
    } finally {
      setIsGenerating(false);
      setStageInfo(null);
    }
  };

  const handleAttachJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error("Invalid JSON attachment: file exceeds the 5 MB limit.");
      }
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("Invalid JSON attachment: file is not well-formed JSON.");
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Invalid JSON attachment: expected a layout JSON object.");
      }
      if (!Array.isArray((parsed as { rooms?: unknown }).rooms)) {
        throw new Error("Invalid JSON attachment: missing 'rooms' array in layout JSON.");
      }
      const canonical = adaptToCanonicalLayout(parsed);
      await importCanonicalLayout(canonical);
      setMessages((prev) => [
        ...prev,
        {
          id: `attach-${Date.now()}`,
          role: "assistant",
          content: `Attached and loaded "${canonical.name}" (${canonical.rooms.length} rooms) into the workspace as the active context.`,
          payload: null,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Invalid JSON attachment");
    } finally {
      e.target.value = "";
    }
  };

  const sizeClass =
    windowMode === "fullscreen"
      ? "inset-0 w-screen h-dvh"
      : windowMode === "expanded"
      ? "top-0 right-0 h-dvh w-[680px] max-w-[92vw]"
      : "top-0 right-0 h-dvh w-[460px] max-w-[92vw]";

  return (
    <section
      aria-label="PharmaLayout AI Copilot"
      className={`fixed ${sizeClass} z-50 bg-[#FFFFFF] border-l border-[#DCE6F0] shadow-2xl flex flex-col h-full overflow-hidden transition-all duration-200`}
    >
      {/* Header */}
      <div className="px-4 py-2.5 bg-[#FFFFFF] border-b border-[#DCE6F0] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#EAF4FF] border border-[#D5E9FA] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#2585D8]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold text-[#142D50] truncate">
                PharmaLayout AI Copilot
              </h2>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#EAF4FF] text-[10px] font-medium text-[#2585D8]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isGenerating ? "bg-amber-500 animate-pulse" : "bg-emerald-500"
                  }`}
                />
                {isGenerating
                  ? "Engineering"
                  : groqApiKey.trim() || groqEnvConfigured
                  ? "AI Engine Ready"
                  : "Local Parser"}
              </span>
            </div>
            <p className="text-[10px] text-[#64748B] truncate">
              Describe your pharmaceutical facility. Let AI engineer the layout.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setGroqOpen((v) => !v)}
            title="Configure AI Engine API Key & Model"
            aria-label="Configure AI Engine API Key"
            className={`p-1.5 rounded-md transition ${
              groqOpen || groqApiKey.trim()
                ? "bg-[#EAF4FF] text-[#2585D8]"
                : "hover:bg-[#F0F6FC] text-[#142D50]"
            }`}
          >
            <Key className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleNewChat}
            title="New Conversation"
            aria-label="New Conversation"
            className="p-1.5 rounded-md hover:bg-[#F0F6FC] text-[#142D50]"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              title="Conversation History"
              aria-label="Conversation History"
              className={`p-1.5 rounded-md transition ${
                historyOpen ? "bg-[#EAF4FF] text-[#2585D8]" : "hover:bg-[#F0F6FC] text-[#142D50]"
              }`}
            >
              <History className="w-3.5 h-3.5" />
            </button>

            {historyOpen && (
              <div className="absolute right-0 mt-1.5 w-64 max-h-72 overflow-y-auto rounded-lg bg-[#FFFFFF] border border-[#DCE6F0] shadow-xl z-50 p-1.5 space-y-1">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B] border-b border-[#DCE6F0]">
                  Saved Conversations
                </div>
                {conversations.length === 0 ? (
                  <div className="px-2 py-3 text-xs text-[#64748B] text-center">
                    No prior conversations yet.
                  </div>
                ) : (
                  conversations.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => void handleSelectConversation(c.id)}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-[#F0F6FC] cursor-pointer text-xs text-[#172B45]"
                    >
                      <span className="truncate">{c.title}</span>
                      <button
                        type="button"
                        onClick={(e) => void handleDeleteConversation(c.id, e)}
                        aria-label="Delete conversation"
                        className="p-0.5 text-[#64748B] hover:text-red-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            title="Clear Conversation"
            aria-label="Clear Conversation"
            className="p-1.5 rounded-md hover:bg-[#F0F6FC] text-[#64748B] hover:text-[#142D50]"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setWindowMode("minimized")}
            title="Minimize"
            aria-label="Minimize AI Copilot"
            className="p-1.5 rounded-md hover:bg-[#F0F6FC] text-[#142D50]"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              setWindowMode((m) =>
                m === "normal" ? "expanded" : m === "expanded" ? "fullscreen" : "normal"
              )
            }
            title="Toggle Expand / Fullscreen"
            aria-label="Toggle Expand or Fullscreen"
            className="p-1.5 rounded-md hover:bg-[#F0F6FC] text-[#142D50]"
          >
            {windowMode === "fullscreen" ? (
              <Minimize2 className="w-3.5 h-3.5 text-[#2585D8]" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close AI Copilot"
            aria-label="Close AI Copilot"
            className="p-1.5 rounded-md hover:bg-red-50 text-[#64748B] hover:text-red-600"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      {/* Header */}
      </div>

      {/* AI Engine API Key & Model Configuration Bar */}
      {groqOpen && (
        <div className="px-4 py-2.5 bg-[#EAF4FF]/60 border-b border-[#DCE6F0] space-y-2 text-xs shrink-0">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#142D50]">AI Engine Integration</span>
            <span className="text-[10px] text-[#64748B]">
              {groqEnvConfigured ? "Server AI key detected" : "Stored locally in browser"}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="password"
              value={groqApiKey}
              onChange={(e) => {
                const v = e.target.value;
                setGroqApiKey(v);
                localStorage.setItem("pl_groq_api_key", v);
              }}
              placeholder="Paste AI Engine API Key"
              aria-label="AI Engine API Key"
              className="sm:col-span-7 px-2.5 py-1.5 rounded-md bg-[#FFFFFF] border border-[#DCE6F0] text-xs text-[#172B45] focus:border-[#2585D8] focus:outline-none"
            />
            <select
              value={groqModel}
              onChange={(e) => {
                const m = e.target.value;
                setGroqModel(m);
                localStorage.setItem("pl_groq_model", m);
              }}
              aria-label="AI Engine Model"
              className="sm:col-span-5 px-2 py-1.5 rounded-md bg-[#FFFFFF] border border-[#DCE6F0] text-xs text-[#172B45] focus:border-[#2585D8] focus:outline-none"
            >
              <option value="llama-3.1-8b-instant">llama-3.1-8b-instant</option>
              <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile</option>
              <option value="llama3-70b-8192">llama3-70b-8192</option>
              <option value="llama3-8b-8192">llama3-8b-8192</option>
              <option value="mixtral-8x7b-32768">mixtral-8x7b-32768</option>
              <option value="gemma2-9b-it">gemma2-9b-it</option>
            </select>
          </div>
        </div>
      )}

      {/* Conversation Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F4F7FB]">
        {messages.length === 0 && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#DCE6F0] text-xs text-[#172B45] leading-relaxed">
              <div className="font-semibold text-[#142D50] mb-1">
                Generative Pharmaceutical Facility Design
              </div>
              Describe your cleanroom zones, target areas, equipment, or follow-up modifications.
              Every generated layout is synthesized by the graph spatial engine and loaded directly
              into the 2D &amp; 3D workspace.
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Prompt Suggestions
                </div>
                <button
                  type="button"
                  onClick={handleRefreshPrompts}
                  title="Show next 3 prompt suggestions"
                  aria-label="Refresh prompt suggestions"
                  className="p-1 rounded-md text-[#64748B] hover:text-[#2585D8] hover:bg-[#EAF4FF] transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {visiblePrompts.map((s) => (
                  <button
                    key={s.title}
                    type="button"
                    onClick={() => void submitPrompt(s.prompt)}
                    className="text-left p-2.5 rounded-lg bg-[#FFFFFF] hover:bg-[#EAF4FF] border border-[#DCE6F0] hover:border-[#2585D8]/60 transition"
                  >
                    <div className="text-xs font-semibold text-[#142D50]">{s.title}</div>
                    <div className="text-[11px] text-[#64748B] mt-0.5 line-clamp-2">{s.prompt}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {messages.map((msg) => {
          if (msg.role === "user") {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] px-3.5 py-2.5 rounded-xl bg-[#142D50] text-white text-xs leading-relaxed shadow-sm">
                  {msg.content}
                </div>
              </div>
            );
          }

          const payload = msg.payload as Partial<CopilotResponse> | null;
          const metrics = payload?.metrics ?? null;
          const validation = payload?.validation ?? null;
          const resLayout = payload?.layout ?? null;
          const alts = payload?.alternatives ?? [];
          const reportOpen = expandedReports[msg.id] ?? false;

          return (
            <div key={msg.id} className="space-y-2.5">
              <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#DCE6F0] text-xs text-[#172B45] shadow-sm space-y-3">
                <p className="leading-relaxed">{msg.content}</p>

                {/* Chemical Composition & Branching Breakdown Card */}
                {payload?.parsed_spec?.products && payload.parsed_spec.products.length > 0 && (
                  <div className="rounded-lg border border-purple-200 bg-purple-50/70 p-2.5 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-purple-900">
                        Chemical Composition & Branching Breakdown
                      </span>
                      {metrics?.shared_rooms_saved ? (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                          Saved {metrics.shared_rooms_saved} rooms (~{Math.round(metrics.estimated_area_saved_m2 ?? 0)} m²)
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {payload.parsed_spec.products.map((p) => (
                        <span
                          key={p.name}
                          className="px-1.5 py-0.5 rounded bg-white border border-purple-200 text-[10px] text-purple-900"
                        >
                          <strong>{p.name}</strong> ({p.product_category.replace("_", " ")} · {p.apis.join("+")})
                        </span>
                      ))}
                    </div>
                    {payload.parsed_spec.divergence_summary && (
                      <p className="text-[10px] text-purple-800 leading-snug">
                        {payload.parsed_spec.divergence_summary}
                      </p>
                    )}
                  </div>
                )}

                {/* Parsed Engineering Requirements Chips */}
                {payload?.parsed_spec && payload.parsed_spec.rooms.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1 border-t border-[#DCE6F0]">
                    {payload.parsed_spec.rooms.slice(0, 8).map((rm) => (
                      <span
                        key={rm.name}
                        className="px-2 py-0.5 rounded bg-[#EAF4FF] border border-[#D5E9FA] text-[10px] font-medium text-[#142D50]"
                      >
                        {rm.name} ({rm.iso_class})
                      </span>
                    ))}
                  </div>
                )}

                {/* Generated Layout Result Card */}
                {metrics && resLayout && (
                  <div className="rounded-lg border border-[#DCE6F0] bg-[#F4F7FB] p-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#142D50]">
                        {alts.length > 0 ? "3 Alternatives Generated" : "Layout Generated Successfully"}
                      </span>
                      <span className="font-mono text-[10px] text-[#2585D8] font-semibold">
                        {metrics.total_area_m2} m² · {metrics.spatial_utilization_pct}% Util
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div className="p-2 rounded bg-[#FFFFFF] border border-[#DCE6F0]">
                        <div className="text-[#64748B]">Rooms</div>
                        <div className="font-mono font-bold text-[#142D50]">{metrics.room_count}</div>
                      </div>
                      <div className="p-2 rounded bg-[#FFFFFF] border border-[#DCE6F0]">
                        <div className="text-[#64748B]">Equipment</div>
                        <div className="font-mono font-bold text-[#142D50]">{metrics.equipment_count}</div>
                      </div>
                      <div className="p-2 rounded bg-[#FFFFFF] border border-[#DCE6F0]">
                        <div className="text-[#64748B]">Airlocks</div>
                        <div className="font-mono font-bold text-[#142D50]">{metrics.airlock_count}</div>
                      </div>
                      <div className="p-2 rounded bg-[#FFFFFF] border border-[#DCE6F0]">
                        <div className="text-[#64748B]">Prod. Zones</div>
                        <div className="font-mono font-bold text-[#142D50]">{metrics.production_zone_count}</div>
                      </div>
                      <div className="p-2 rounded bg-[#FFFFFF] border border-[#DCE6F0]">
                        <div className="text-[#64748B]">Corridors</div>
                        <div className="font-mono font-bold text-[#142D50]">{metrics.corridor_count}</div>
                      </div>
                      <div className="p-2 rounded bg-[#FFFFFF] border border-[#DCE6F0]">
                        <div className="text-[#64748B]">Mat. Travel</div>
                        <div className="font-mono font-bold text-[#142D50]">
                          {metrics.material_travel_distance_m} m
                        </div>
                      </div>
                    </div>

                    {/* Alternatives switcher if 3 alternatives were generated */}
                    {alts.length > 0 && (
                      <div className="grid grid-cols-3 gap-1.5">
                        {alts.map((alt) => (
                          <button
                            key={alt.label}
                            type="button"
                            onClick={() => applyAILayout(alt.layout, `Apply Alt ${alt.label}`)}
                            className="p-2 rounded-md bg-[#FFFFFF] hover:bg-[#EAF4FF] border border-[#DCE6F0] hover:border-[#2585D8] text-left transition"
                          >
                            <div className="font-bold text-[#2585D8]">Alt {alt.label}</div>
                            <div className="text-[10px] text-[#64748B] font-mono">
                              {alt.metrics.total_area_m2}m² · {alt.metrics.material_travel_distance_m}m
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Validation Summary */}
                    {validation && (
                      <div className="space-y-1.5">
                        {validation.items.slice(0, reportOpen ? undefined : 3).map((item, idx) => (
                          <div
                            key={`${item.title}-${idx}`}
                            className="flex items-start gap-1.5 text-[11px] bg-[#FFFFFF] p-2 rounded border border-[#DCE6F0]"
                          >
                            {item.severity === "PASS" && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            )}
                            {item.severity === "WARNING" && (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            )}
                            {item.severity === "FAIL" && (
                              <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                            )}
                            <div>
                              <span className="font-semibold text-[#142D50]">{item.title}: </span>
                              <span className="text-[#64748B]">{item.detail}</span>
                            </div>
                          </div>
                        ))}
                        <div className="text-[10px] text-[#64748B] italic">{validation.disclaimer}</div>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => applyAILayout(resLayout, "Apply AI Layout")}
                        className="px-2.5 py-1.5 rounded-md bg-[#2585D8] hover:bg-[#1D416B] text-white font-semibold text-[11px] transition"
                      >
                        Apply to Workspace
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          applyAILayout(resLayout, "Preview AI 2D");
                          setViewLayoutMode("2d");
                        }}
                        className="px-2.5 py-1.5 rounded-md bg-[#FFFFFF] hover:bg-[#EAF4FF] border border-[#DCE6F0] text-[#142D50] font-medium text-[11px] inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3 text-[#2585D8]" />
                        Preview 2D
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          applyAILayout(resLayout, "Preview AI 3D");
                          setViewLayoutMode("3d");
                        }}
                        className="px-2.5 py-1.5 rounded-md bg-[#FFFFFF] hover:bg-[#EAF4FF] border border-[#DCE6F0] text-[#142D50] font-medium text-[11px] inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3 text-[#2585D8]" />
                        Preview 3D
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (payload?.parsed_spec?.raw_prompt) {
                            void submitPrompt(payload.parsed_spec.raw_prompt);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-md bg-[#FFFFFF] hover:bg-[#F0F6FC] border border-[#DCE6F0] text-[#142D50] font-medium text-[11px] inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Regenerate
                      </button>
                      <button
                        type="button"
                        onClick={onOpenCompare}
                        className="px-2.5 py-1.5 rounded-md bg-[#FFFFFF] hover:bg-[#F0F6FC] border border-[#DCE6F0] text-[#142D50] font-medium text-[11px] inline-flex items-center gap-1"
                      >
                        <GitCompare className="w-3 h-3 text-[#2585D8]" />
                        Compare
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReports((prev) => ({ ...prev, [msg.id]: !reportOpen }))
                        }
                        className="px-2.5 py-1.5 rounded-md bg-[#FFFFFF] hover:bg-[#F0F6FC] border border-[#DCE6F0] text-[#142D50] font-medium text-[11px] inline-flex items-center gap-1"
                      >
                        <FileText className="w-3 h-3 text-[#2585D8]" />
                        {reportOpen ? "Hide Report" : "Engineering Report"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Real 7-Stage Pipeline Progress */}
        {isGenerating && stageInfo && (
          <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D5E9FA] space-y-2 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-[#142D50]">
              <span>
                Stage {stageInfo.index + 1} / {stageInfo.stages.length}: {stageInfo.label}
              </span>
              <span className="font-mono text-[#2585D8]">
                {Math.round(((stageInfo.index + 1) / stageInfo.stages.length) * 100)}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#EAF4FF] overflow-hidden">
              <div
                className="h-full bg-[#2585D8] transition-all duration-200"
                style={{
                  width: `${Math.round(((stageInfo.index + 1) / stageInfo.stages.length) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-3 bg-[#FFFFFF] border-t border-[#DCE6F0] space-y-2 shrink-0">
        <textarea
          rows={3}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submitPrompt(input);
            }
          }}
          placeholder="Describe the pharmaceutical facility you want to design..."
          aria-label="AI Copilot prompt input"
          className="w-full p-2.5 rounded-lg bg-[#F4F7FB] border border-[#DCE6F0] focus:bg-[#FFFFFF] focus:border-[#2585D8] focus:outline-none text-xs text-[#172B45] placeholder:text-[#64748B] resize-none"
        />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleAttachJson(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach layout JSON"
              aria-label="Attach layout JSON"
              className="p-1.5 rounded-md border border-[#DCE6F0] hover:bg-[#F0F6FC] text-[#142D50]"
            >
              <Paperclip className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] text-[#64748B]">
              Enter to send · Shift+Enter for new line
            </span>
          </div>

          {isGenerating ? (
            <button
              type="button"
              onClick={handleStop}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Square className="w-3 h-3" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void submitPrompt(input)}
              disabled={!input.trim()}
              className="px-3.5 py-1.5 rounded-lg bg-[#2585D8] hover:bg-[#1D416B] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
