import React from "react";

const STEPS = [
  {
    num: "01",
    title: "Define Requirements",
    desc: "Configure facility dimensions, room types, equipment categories, and operational constraints.",
  },
  {
    num: "02",
    title: "Generate Layouts",
    desc: "Use PharmaLayout-GNN to generate candidate spatial arrangements across distinct topologies.",
  },
  {
    num: "03",
    title: "Evaluate & Optimize",
    desc: "Examine room relationships, equipment clearances, pressure zoning, and movement paths.",
  },
  {
    num: "04",
    title: "Visualize & Validate",
    desc: "Inspect the facility in synchronized 2D and 3D and review conceptual rule-based checks.",
  },
];

export const WorkflowSection: React.FC = () => {
  return (
    <section id="workflow" className="py-20 lg:py-24 bg-white border-t border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2185D5]">
            Engineering Workflow
          </p>
          <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#101827]">
            Structured From Concept to BIM Handover.
          </h2>
        </div>

        {/* Horizontal on desktop, vertical on mobile */}
        <div className="mt-14 relative">
          <div
            aria-hidden="true"
            className="hidden lg:block absolute top-6 left-6 right-6 h-0.5 bg-slate-200"
          />
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 relative">
            {STEPS.map((step) => (
              <div
                key={step.num}
                className="relative flex lg:flex-col items-start gap-4 lg:gap-0 pl-4 lg:pl-0 border-l-2 lg:border-l-0 border-slate-200"
              >
                <div className="w-12 h-12 rounded-xl bg-[#101827] text-[#36C5E8] font-mono text-sm font-bold flex items-center justify-center shrink-0 shadow-sm relative z-10">
                  {step.num}
                </div>
                <div className="lg:mt-5">
                  <h3 className="text-lg font-semibold text-[#101827]">{step.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
