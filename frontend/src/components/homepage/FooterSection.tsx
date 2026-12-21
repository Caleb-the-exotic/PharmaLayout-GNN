import React from "react";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "./Navbar";

interface FooterSectionProps {
  onLaunchWorkspace: () => void;
}

export const FooterSection: React.FC<FooterSectionProps> = ({ onLaunchWorkspace }) => {
  return (
    <>
      {/* Final CTA Banner */}
      <section className="py-20 bg-gradient-to-r from-[#101827] via-[#17243A] to-[#101827] text-white border-t border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">
            Build Better Pharmaceutical Facilities. With Intelligence.
          </h2>
          <p className="text-base text-slate-300 max-w-2xl mx-auto">
            Launch the interactive CAD/BIM workspace to edit floor plans, inspect 3D cleanroom
            models, compare generated alternatives, and validate engineering constraints.
          </p>
          <div>
            <button
              type="button"
              onClick={onLaunchWorkspace}
              className="px-7 py-3.5 rounded-lg bg-[#2185D5] hover:bg-[#1a73ba] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg transition"
            >
              Enter PharmaLayout-GNN
              <ArrowRight className="w-4 h-4 text-[#36C5E8]" />
            </button>
          </div>
        </div>
      </section>

      {/* Enterprise Footer */}
      <footer id="footer" className="bg-[#0B111D] text-slate-400 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="space-y-3">
              <BrandLogo dark />
              <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
                AI-assisted pharmaceutical cleanroom spatial planning, 2D/3D CAD editing, and
                conceptual rule-based facility validation.
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-3">
                Platform
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <a href="#top" className="hover:text-white transition">
                    Product
                  </a>
                </li>
                <li>
                  <a href="#capabilities" className="hover:text-white transition">
                    Platform Capabilities
                  </a>
                </li>
                <li>
                  <a href="#technology" className="hover:text-white transition">
                    Technology
                  </a>
                </li>
                <li>
                  <a href="#workflow" className="hover:text-white transition">
                    Documentation
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-3">
                Company
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <a href="#technology" className="hover:text-white transition">
                    About
                  </a>
                </li>
                <li>
                  <a href="#footer" className="hover:text-white transition">
                    Contact
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-3">
                Legal
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <a href="#footer" className="hover:text-white transition">
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a href="#footer" className="hover:text-white transition">
                    Terms of Service
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
            <span>
              &copy; {new Date().getFullYear()} PharmaLayout-GNN Engineering Platform. All rights
              reserved.
            </span>
            <span>Conceptual Engineering &amp; Spatial Planning Software</span>
          </div>
        </div>
      </footer>
    </>
  );
};
