import React, { useState } from "react";
import { ArrowRight, Box, Layers, Route, View } from "lucide-react";

interface PlatformShowcaseProps {
  onLaunchWorkspace: () => void;
}

const SHOWCASE_TABS = [
  {
    id: "2d",
    label: "2D Floor Plan",
    icon: Layers,
    summary:
      "Interactive CAD floor plan with snap-to-grid, 8-handle room resizing, door swing arcs, and real-time area calculations.",
  },
  {
    id: "3d",
    label: "3D Cleanroom Model",
    icon: View,
    summary:
      "Synchronized 3D architectural BIM viewport with cutaway, X-ray, exploded, and pressure visualization modes.",
  },
  {
    id: "equipment",
    label: "Equipment & Properties",
    icon: Box,
    summary:
      "Categorized pharmaceutical equipment library with maintenance/operator clearance envelopes and room compatibility.",
  },
  {
    id: "flow",
    label: "Flow & Compliance",
    icon: Route,
    summary:
      "Material and personnel flow routing with automatic cross-flow detection and conceptual rule-based checks.",
  },
] as const;

type ShowcaseTabId = (typeof SHOWCASE_TABS)[number]["id"];

export const PlatformShowcase: React.FC<PlatformShowcaseProps> = ({ onLaunchWorkspace }) => {
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>("2d");
  const current = SHOWCASE_TABS.find((t) => t.id === activeTab)!;

  return (
    <section id="showcase" className="py-20 lg:py-24 bg-[#F5F7FA] border-t border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#2185D5]">
              Interactive Platform Showcase
            </p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#101827]">
              From Engineering Constraints to Intelligent Layouts.
            </h2>
          </div>

          <button
            type="button"
            onClick={onLaunchWorkspace}
            className="self-start lg:self-auto px-5 py-2.5 rounded-lg bg-[#101827] hover:bg-[#17243A] text-white text-sm font-semibold inline-flex items-center gap-2 transition"
          >
            Open Live Workspace
            <ArrowRight className="w-4 h-4 text-[#36C5E8]" />
          </button>
        </div>

        {/* Controlled Tab Bar */}
        <div className="mt-8 flex flex-wrap gap-2">
          {SHOWCASE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition border ${
                  active
                    ? "bg-[#101827] text-white border-[#101827] shadow-sm"
                    : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? "text-[#36C5E8]" : "text-slate-500"}`} />
                {tab.label}
              </button>
            );
          })}
        </div>

        <p className="mt-4 text-sm text-slate-600 max-w-3xl">{current.summary}</p>

        {/* CAD Application Window Frame */}
        <div className="mt-6 rounded-2xl bg-[#101827] border border-slate-800 shadow-2xl overflow-hidden">
          {/* Window Title Bar */}
          <div className="px-4 py-2.5 bg-[#0D131F] border-b border-slate-800 flex items-center justify-between text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-600" />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-600" />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-600" />
              <span className="ml-2 font-mono text-[11px] text-slate-400">
                PharmaLayout-GNN Workspace — Sterile &amp; OSD Facility (Alt A)
              </span>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#2185D5]/20 text-[#36C5E8] font-mono text-[11px]">
              {current.label}
            </span>
          </div>

          {/* Interactive Preview Body */}
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[380px]">
            {/* Left Mini Equipment Sidebar */}
            <div className="lg:col-span-3 bg-[#101827] border-b lg:border-b-0 lg:border-r border-slate-800 p-4 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Equipment Library
              </div>
              {[
                { name: "Aseptic Filler AF-301", dim: "4.5×2.2m · Clr 1.0m", color: "#36C5E8" },
                { name: "Compounding Vessel MV-201", dim: "2.4×2.4m · Clr 1.0m", color: "#2185D5" },
                { name: "Autoclave AC-101", dim: "2.5×1.8m · Clr 1.0m", color: "#F59E0B" },
                { name: "Cleanroom AHU-01", dim: "3.0×4.5m · Clr 1.2m", color: "#94A3B8" },
              ].map((eq) => (
                <div
                  key={eq.name}
                  className="p-2.5 rounded-lg bg-[#17243A]/70 border border-slate-700/60"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: eq.color }}
                    />
                    <span className="text-xs font-medium text-slate-100">{eq.name}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-1">{eq.dim}</div>
                </div>
              ))}
            </div>

            {/* Center Viewport */}
            <div className="lg:col-span-6 bg-[#0B111D] p-4 flex items-center justify-center">
              <svg viewBox="0 0 520 300" className="w-full h-auto max-h-[320px]">
                {/* Rooms */}
                <rect x="20" y="20" width="110" height="80" fill="#64748B" fillOpacity="0.2" stroke="#94A3B8" strokeWidth="1.5" />
                <text x="75" y="58" fill="#E2E8F0" fontSize="10" fontWeight="600" textAnchor="middle">Raw Storage</text>
                <text x="75" y="72" fill="#94A3B8" fontSize="8.5" fontFamily="monospace" textAnchor="middle">CNC · +5 Pa</text>

                <rect x="130" y="20" width="75" height="80" fill="#FBBF24" fillOpacity="0.2" stroke="#FBBF24" strokeWidth="1.5" />
                <text x="167" y="58" fill="#FEF3C7" fontSize="10" fontWeight="600" textAnchor="middle">MAL-01</text>
                <text x="167" y="72" fill="#FBBF24" fontSize="8.5" fontFamily="monospace" textAnchor="middle">ISO 8 · +15 Pa</text>

                <rect x="205" y="20" width="145" height="80" fill="#A78BFA" fillOpacity="0.22" stroke="#A78BFA" strokeWidth="1.5" />
                <text x="277" y="56" fill="#EDE9FE" fontSize="10" fontWeight="600" textAnchor="middle">Compounding</text>
                <text x="277" y="70" fill="#C4B5FD" fontSize="8.5" fontFamily="monospace" textAnchor="middle">ISO 7 · +30 Pa</text>

                <rect x="350" y="20" width="140" height="80" fill="#34D399" fillOpacity="0.14" stroke="#34D399" strokeWidth="1.5" />
                <text x="420" y="56" fill="#D1FAE5" fontSize="10" fontWeight="600" textAnchor="middle">Equip Washing</text>
                <text x="420" y="70" fill="#6EE7B7" fontSize="8.5" fontFamily="monospace" textAnchor="middle">ISO 8 · +15 Pa</text>

                {/* Clean Corridor */}
                <rect x="20" y="100" width="470" height="44" fill="#2185D5" fillOpacity="0.16" stroke="#2185D5" strokeWidth="1.5" />
                <text x="255" y="126" fill="#BAE6FD" fontSize="10" fontWeight="600" textAnchor="middle">
                  Clean Corridor Spine · ISO 8 · +20 Pa
                </text>

                {/* Bottom Wing */}
                <rect x="20" y="144" width="100" height="110" fill="#FBBF24" fillOpacity="0.16" stroke="#FBBF24" strokeWidth="1.5" />
                <text x="70" y="198" fill="#FEF3C7" fontSize="10" fontWeight="600" textAnchor="middle">Change Room</text>

                <rect x="120" y="144" width="75" height="110" fill="#2DD4BF" fillOpacity="0.2" stroke="#2DD4BF" strokeWidth="1.5" />
                <text x="157" y="198" fill="#CCFBF1" fontSize="10" fontWeight="600" textAnchor="middle">PAL-01</text>

                <rect x="195" y="144" width="175" height="110" fill="#36C5E8" fillOpacity="0.25" stroke="#36C5E8" strokeWidth="2" />
                <text x="282" y="192" fill="#FFFFFF" fontSize="11" fontWeight="700" textAnchor="middle">Aseptic Filling</text>
                <text x="282" y="208" fill="#7DD3FC" fontSize="9" fontFamily="monospace" textAnchor="middle">ISO 5 · +45 Pa · 54.0 m²</text>

                <rect x="370" y="144" width="120" height="110" fill="#FBBF24" fillOpacity="0.16" stroke="#FBBF24" strokeWidth="1.5" />
                <text x="430" y="198" fill="#FEF3C7" fontSize="10" fontWeight="600" textAnchor="middle">Packaging</text>

                {/* Flow overlay when flow tab active or always subtle */}
                <polyline
                  points="75,60 167,60 167,122 277,122 277,60 282,198 430,198"
                  fill="none"
                  stroke="#34D399"
                  strokeWidth={activeTab === "flow" ? "2.8" : "1.5"}
                  strokeOpacity={activeTab === "flow" ? "0.95" : "0.45"}
                />
                <polyline
                  points="70,198 157,198 245,198"
                  fill="none"
                  stroke="#36C5E8"
                  strokeWidth={activeTab === "flow" ? "2.8" : "1.5"}
                  strokeDasharray="5 3"
                  strokeOpacity={activeTab === "flow" ? "0.95" : "0.5"}
                />
              </svg>
            </div>

            {/* Right Properties / Compliance Preview */}
            <div className="lg:col-span-3 bg-[#101827] border-t lg:border-t-0 lg:border-l border-slate-800 p-4 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {activeTab === "flow" ? "Rule-Based Validation" : "Room Properties"}
              </div>
              {activeTab === "flow" ? (
                <div className="space-y-2 text-xs">
                  <div className="p-2 rounded bg-emerald-950/40 border border-emerald-500/40 text-emerald-200">
                    PASS · Pressure Cascade (+45 Pa &gt; +25 Pa)
                  </div>
                  <div className="p-2 rounded bg-emerald-950/40 border border-emerald-500/40 text-emerald-200">
                    PASS · PAL/MAL Airlock Coverage
                  </div>
                  <div className="p-2 rounded bg-emerald-950/40 border border-emerald-500/40 text-emerald-200">
                    PASS · Material/Personnel Separation
                  </div>
                  <div className="text-[10px] text-slate-400 pt-1">
                    Conceptual rule-based checks only.
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">Room</span>
                    <span className="text-slate-100 font-medium">Aseptic Filling</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">ISO Class</span>
                    <span className="text-[#36C5E8] font-mono">ISO 5</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">Pressure</span>
                    <span className="text-slate-100 font-mono">+45 Pa</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">Dimensions</span>
                    <span className="text-slate-100 font-mono">9.0 × 6.0 × 3.5 m</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-400">Airlock</span>
                    <span className="text-slate-100">PAL-01</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
