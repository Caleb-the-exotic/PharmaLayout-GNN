import React, { useEffect, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";

interface NavbarProps {
  onLaunchWorkspace: () => void;
}

const NAV_LINKS = [
  { label: "Product", href: "#capabilities" },
  { label: "Solutions", href: "#showcase" },
  { label: "Documentation", href: "#workflow" },
  { label: "Technology", href: "#technology" },
  { label: "About", href: "#footer" },
];

export const BrandLogo: React.FC<{ dark?: boolean }> = ({ dark = false }) => (
  <div className="flex items-center gap-2.5">
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="7" fill={dark ? "#17243A" : "#101827"} />
      <rect x="6" y="7" width="9" height="8" rx="1.5" stroke="#36C5E8" strokeWidth="1.75" />
      <rect x="17" y="7" width="9" height="8" rx="1.5" stroke="#2185D5" strokeWidth="1.75" />
      <rect x="6" y="17" width="20" height="8" rx="1.5" stroke="#94A3B8" strokeWidth="1.5" />
      <circle cx="15" cy="11" r="1.5" fill="#36C5E8" />
      <circle cx="17" cy="21" r="1.5" fill="#2185D5" />
    </svg>
    <div className="leading-tight">
      <div
        className={`text-sm font-bold tracking-tight ${
          dark ? "text-white" : "text-[#101827]"
        }`}
      >
        PharmaLayout<span className="text-[#2185D5]">-GNN</span>
      </div>
      <div className="text-[10px] font-medium tracking-wider uppercase text-[#64748B]">
        Facility Engineering
      </div>
    </div>
  </div>
);

export const Navbar: React.FC<NavbarProps> = ({ onLaunchWorkspace }) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 transition-all duration-200 ${
        scrolled
          ? "bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-sm"
          : "bg-[#F5F7FA]/90 backdrop-blur-sm border-b border-transparent"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <a href="#top" className="focus:outline-none">
          <BrandLogo />
        </a>

        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-7">
          {NAV_LINKS.map((item) => (
            <a
              key={item.label}
              href={item.href}
              className="text-sm font-medium text-slate-600 hover:text-[#101827] transition-colors"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-3">
          <button
            type="button"
            onClick={onLaunchWorkspace}
            className="px-4 py-2 rounded-lg bg-[#101827] hover:bg-[#17243A] text-white text-sm font-semibold inline-flex items-center gap-2 transition shadow-sm"
          >
            Launch Workspace
            <ArrowRight className="w-4 h-4 text-[#36C5E8]" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-200/60"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-4 space-y-3">
          <div className="flex flex-col space-y-2">
            {NAV_LINKS.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="text-sm font-medium text-slate-700 py-1.5"
              >
                {item.label}
              </a>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-200 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onLaunchWorkspace();
              }}
              className="w-full py-2.5 rounded-lg bg-[#101827] text-white text-sm font-semibold"
            >
              Launch Workspace
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
