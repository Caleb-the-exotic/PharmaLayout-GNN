import React from "react";
import {
  Box,
  Cpu,
  Gauge,
  GitCompare,
  Layers,
  Route,
  ShieldCheck,
  View,
} from "lucide-react";

const CAPABILITIES = [
  {
    title: "AI-Generated Layouts",
    desc: "Generate optimized pharmaceutical facility arrangements using graph-based spatial intelligence.",
    icon: Cpu,
    tag: "GNN Engine",
  },
  {
    title: "Cleanroom Classification",
    desc: "Organize facility spaces according to ISO 5, 6, 7, 8 and CNC cleanroom classifications.",
    icon: Layers,
    tag: "ISO 14644",
  },
  {
    title: "Intelligent Equipment Placement",
    desc: "Arrange pharmaceutical equipment while respecting maintenance, operator, and room constraints.",
    icon: Box,
    tag: "Clearance Envelopes",
  },
  {
    title: "Pressure Zoning",
    desc: "Visualize cleanroom pressure differentials and configurable cascade requirements per room.",
    icon: Gauge,
    tag: "Cascade Rules",
  },
  {
    title: "Material & Personnel Flow",
    desc: "Analyze movement paths across airlocks and corridors and detect cross-flow intersections.",
    icon: Route,
    tag: "Cross-Flow Detection",
  },
  {
    title: "Compliance Validation",
    desc: "Evaluate layout constraints continuously and surface conceptual rule-based engineering issues.",
    icon: ShieldCheck,
    tag: "Rule Registry",
  },
  {
    title: "2D & 3D Visualization",
    desc: "Switch seamlessly between technical 2D floor plans and interactive 3D BIM facility models.",
    icon: View,
    tag: "Synchronized CAD",
  },
  {
    title: "Alternative Layout Comparison",
    desc: "Compare multiple generated facility configurations side-by-side on area, flows, and checks.",
    icon: GitCompare,
    tag: "Alt A / B / C",
  },
];

export const CapabilitiesSection: React.FC = () => {
  return (
    <section id="capabilities" className="py-20 lg:py-24 bg-white border-t border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2185D5]">
            Platform Capabilities
          </p>
          <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#101827]">
            Everything Required to Engineer a Compliant Facility.
          </h2>
          <p className="mt-3 text-base text-slate-600">
            Built for process engineers, cleanroom architects, and facility planners who require
            precision geometry, spatial traceability, and rapid design iteration.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.title}
                className="group rounded-xl border border-slate-200 bg-[#F5F7FA]/60 hover:bg-white p-6 transition-all hover:shadow-lg hover:border-[#2185D5]/40"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-lg bg-[#101827] text-[#36C5E8] flex items-center justify-center group-hover:bg-[#2185D5] group-hover:text-white transition-colors">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-slate-200/70 text-slate-700">
                    {cap.tag}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-[#101827]">{cap.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{cap.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
