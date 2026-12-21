import React from "react";
import { Building2, Cpu, FileCheck2, Layers, Network, ShieldAlert } from "lucide-react";

const TECH_PILLARS = [
  {
    title: "Graph Neural Networks",
    desc: "Models rooms, airlocks, and corridors as topological nodes and edges for spatial reasoning.",
    icon: Network,
  },
  {
    title: "Hierarchical Spatial Optimization",
    desc: "Decomposes cleanroom suites into classified wings, spine corridors, and utility cores.",
    icon: Layers,
  },
  {
    title: "Constraint-Based Layout Generation",
    desc: "Enforces non-overlap, equipment containment, and adjacency constraints during synthesis.",
    icon: Cpu,
  },
  {
    title: "ISO 14644 Cleanroom Classification",
    desc: "Tracks per-room ISO 5–8 and CNC zoning with configurable class-transition rules.",
    icon: FileCheck2,
  },
  {
    title: "cGMP-Oriented Design Constraints",
    desc: "Evaluates conceptual pressure cascades, PAL/MAL airlocks, and material/personnel separation.",
    icon: ShieldAlert,
  },
  {
    title: "BIM & IFC Interoperability",
    desc: "Exports canonical geometry to IFC4 via IfcOpenShell alongside SVG, PNG, and JSON.",
    icon: Building2,
  },
];

export const TechnologySection: React.FC = () => {
  return (
    <section
      id="technology"
      className="py-20 lg:py-24 bg-[#101827] text-white border-t border-slate-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#36C5E8]">
              Technology Foundation
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">
              Where Graph Intelligence Meets Pharmaceutical Engineering.
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Every layout is represented by a single canonical spatial model in metres, powering
              real-time 2D CAD editing, 3D architectural visualization, and deterministic rule
              evaluation.
            </p>

            {/* Technical Graph-to-BIM Diagram */}
            <div className="rounded-xl bg-[#0B111D] border border-slate-800 p-4">
              <svg
                viewBox="0 0 380 150"
                className="w-full h-auto"
                role="img"
                aria-label="Technical pipeline from Graph Representation to Spatial Constraints and 2D/3D/IFC4 Output"
              >
                <rect x="8" y="38" width="96" height="74" rx="8" fill="#17243A" stroke="#36C5E8" strokeWidth="1.2" />
                <text x="56" y="68" fill="#F8FAFC" fontSize="10" fontWeight="600" textAnchor="middle">Facility Graph</text>
                <text x="56" y="84" fill="#94A3B8" fontSize="8.5" textAnchor="middle">Nodes + Edges</text>

                <line x1="104" y1="75" x2="140" y2="75" stroke="#36C5E8" strokeWidth="1.5" />
                <polygon points="138,71 146,75 138,79" fill="#36C5E8" />

                <rect x="146" y="38" width="96" height="74" rx="8" fill="#17243A" stroke="#2185D5" strokeWidth="1.2" />
                <text x="194" y="68" fill="#F8FAFC" fontSize="10" fontWeight="600" textAnchor="middle">Rule Engine</text>
                <text x="194" y="84" fill="#94A3B8" fontSize="8.5" textAnchor="middle">ISO · Pa · Flows</text>

                <line x1="242" y1="75" x2="278" y2="75" stroke="#2185D5" strokeWidth="1.5" />
                <polygon points="276,71 284,75 276,79" fill="#2185D5" />

                <rect x="284" y="38" width="88" height="74" rx="8" fill="#17243A" stroke="#34D399" strokeWidth="1.2" />
                <text x="328" y="68" fill="#F8FAFC" fontSize="10" fontWeight="600" textAnchor="middle">2D / 3D / IFC4</text>
                <text x="328" y="84" fill="#94A3B8" fontSize="8.5" textAnchor="middle">Canonical Sync</text>
              </svg>
            </div>

            <p className="text-xs text-slate-400">
              Note: Compliance checks provide conceptual rule-based validation for engineering
              review and do not constitute formal cGMP, EU GMP Annex 1, or ISO 14644 regulatory
              certification.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {TECH_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="rounded-xl bg-[#17243A]/80 border border-slate-800 p-5 hover:border-[#2185D5]/50 transition"
                >
                  <Icon className="w-5 h-5 text-[#36C5E8] mb-3" />
                  <h3 className="text-sm font-semibold text-white">{pillar.title}</h3>
                  <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">{pillar.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
