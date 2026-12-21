import React from "react";
import { ArrowRight, ChevronDown, ShieldCheck } from "lucide-react";
import { HeroCleanroom3D } from "./HeroCleanroom3D";

interface HeroSectionProps {
  onLaunchWorkspace: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onLaunchWorkspace }) => {
  return (
    <section
      id="top"
      className="relative overflow-hidden bg-gradient-to-b from-[#F5F7FA] via-white to-[#F5F7FA] pt-12 pb-20 lg:pt-20 lg:pb-28"
    >
      {/* Subtle engineering grid background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        {/* Left Copy */}
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-medium text-[#17243A]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2185D5]" />
            Graph Neural Network Spatial Optimization &amp; Cleanroom CAD/BIM
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-[52px] font-bold tracking-tight text-[#101827] leading-[1.08]">
            Intelligent Pharmaceutical Facility Planning.{" "}
            <span className="text-[#2185D5]">Engineered for Compliance.</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
            Transform pharmaceutical facility planning with AI-powered spatial optimization,
            intelligent equipment placement and regulatory-aware cleanroom design.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            <button
              type="button"
              onClick={onLaunchWorkspace}
              className="px-6 py-3 rounded-lg bg-[#2185D5] hover:bg-[#1a73ba] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-md transition"
            >
              Launch Workspace
              <ArrowRight className="w-4 h-4" />
            </button>
            <a
              href="#capabilities"
              className="px-6 py-3 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-[#101827] text-sm font-semibold inline-flex items-center gap-2 transition"
            >
              Explore the Platform
              <ChevronDown className="w-4 h-4 text-slate-500" />
            </a>
          </div>

          <div className="pt-4 grid grid-cols-3 gap-6 border-t border-slate-200/90 max-w-lg">
            <div>
              <div className="text-xl font-bold text-[#101827]">ISO 5–8</div>
              <div className="text-xs text-slate-500">Cleanroom Zoning</div>
            </div>
            <div>
              <div className="text-xl font-bold text-[#101827]">2D + 3D</div>
              <div className="text-xs text-slate-500">Synchronized CAD/BIM</div>
            </div>
            <div>
              <div className="text-xl font-bold text-[#101827]">IFC4</div>
              <div className="text-xs text-slate-500">OpenBIM Export</div>
            </div>
          </div>
        </div>

        {/* Right Architectural Cleanroom Visualization */}
        <div className="lg:col-span-6">
          <div className="rounded-2xl bg-[#101827] border border-slate-800 shadow-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#36C5E8]" />
                <span className="text-xs font-semibold text-slate-200">
                  Sterile &amp; OSD Cleanroom — Spatial Model
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                +45 Pa Cascade · IFC4 Ready
              </span>
            </div>

            <HeroCleanroom3D />
          </div>
        </div>
      </div>
    </section>
  );
};
