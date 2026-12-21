import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  FlaskConical,
  Layers,
  Plus,
  Ruler,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

export interface WizardGenerationPayload {
  prompt: string;
  facilityLength: number;
  facilityWidth: number;
  facilityHeight: number;
}

interface NewDesignWizardModalProps {
  open: boolean;
  onClose: () => void;
  onGenerate: (payload: WizardGenerationPayload) => void;
}

interface ProductRow {
  name: string;
  api: string;
}

const DIM_PRESETS = [
  { label: "Small", length: 25, width: 18 },
  { label: "Medium", length: 40, width: 25 },
  { label: "Large", length: 60, width: 35 },
];

const DIVERGENCE_OPTIONS = [
  { id: "heating", label: "Heating / Curing" },
  { id: "cooling", label: "Cooling / Stabilization" },
  { id: "extra_chemical", label: "Extra Chemical Addition" },
  { id: "packaging", label: "Different Packaging" },
];

const FORMAT_OPTIONS = [
  { id: "tablets", label: "Tablets / OSD" },
  { id: "liquid_bottles", label: "Liquid Bottles / Syrups" },
  { id: "bandages", label: "Bandages / Dressings" },
  { id: "capsules", label: "Capsules / Ointments" },
];

const ZONE_OPTIONS = [
  "Dispensing",
  "Granulation / Compounding",
  "Coating / Thermal",
  "Primary / Secondary Packaging",
  "QC Lab",
  "Utilities",
];

export const NewDesignWizardModal: React.FC<NewDesignWizardModalProps> = ({
  open,
  onClose,
  onGenerate,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Dimensions
  const [length, setLength] = useState<number>(40);
  const [width, setWidth] = useState<number>(25);
  const [height, setHeight] = useState<number>(3.5);

  // Step 2: Chemical Compositions & Products
  const [products, setProducts] = useState<ProductRow[]>([
    { name: "Dolo-650", api: "Paracetamol" },
    { name: "Paracetamol 500mg", api: "Paracetamol" },
  ]);
  const [shareUpstream, setShareUpstream] = useState(true);
  const [divergences, setDivergences] = useState<string[]>(["packaging"]);

  // Step 3: Manufacturing Scope & Format
  const [formats, setFormats] = useState<string[]>(["tablets"]);
  const [zones, setZones] = useState<string[]>([
    "Dispensing",
    "Granulation / Compounding",
    "Primary / Secondary Packaging",
    "QC Lab",
    "Utilities",
  ]);

  if (!open) return null;

  const totalArea = Math.max(0, Math.round(length * width));

  const toggleItem = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleAddProduct = () => {
    setProducts((prev) => [...prev, { name: "", api: "" }]);
  };

  const handleRemoveProduct = (idx: number) => {
    setProducts((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSubmit = () => {
    const cleanProducts = products.filter((p) => p.name.trim() || p.api.trim());
    const prodDesc = cleanProducts
      .map((p) => (p.api.trim() ? `${p.name.trim() || p.api.trim()} (${p.api.trim()})` : p.name.trim()))
      .join(", ");

    const fmtLabels = FORMAT_OPTIONS.filter((f) => formats.includes(f.id)).map((f) => f.label);
    const divLabels = DIVERGENCE_OPTIONS.filter((d) => divergences.includes(d.id)).map((d) => d.label);

    const parts: string[] = [
      `Design a compact 2D pharmaceutical cleanroom facility fitting strictly inside ${length}m x ${width}m (${totalArea} m², ceiling height ${height}m).`,
    ];
    if (prodDesc) {
      parts.push(`Products and chemical compositions: ${prodDesc}.`);
    }
    if (shareUpstream) {
      parts.push("Share upstream stages for products with matching base APIs and branch downstream at a Divergence Distribution Hub.");
    }
    if (divLabels.length > 0) {
      parts.push(`Downstream divergences: ${divLabels.join(", ")}.`);
    }
    if (fmtLabels.length > 0) {
      parts.push(`Product formats: ${fmtLabels.join(", ")}.`);
    }
    if (zones.length > 0) {
      parts.push(`Required zones: ${zones.join(", ")}.`);
    }

    onGenerate({
      prompt: parts.join(" "),
      facilityLength: Math.max(10, length),
      facilityWidth: Math.max(10, width),
      facilityHeight: Math.max(2.6, height),
    });
    onClose();
  };

  const canProceedStep1 = length >= 10 && width >= 10 && height >= 2.6;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New Facility Design Wizard"
    >
      <div className="max-w-lg w-full bg-white rounded-2xl border border-[#DCE6F0] shadow-2xl overflow-hidden flex flex-col">
        {/* Header & Progress */}
        <div className="px-5 py-4 border-b border-[#DCE6F0] bg-[#F4F7FB]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#EAF4FF] border border-[#D5E9FA] flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-[#2585D8]" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#142D50]">New Facility Design</h2>
                <p className="text-[11px] text-[#64748B]">Step {step} of 3</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close wizard"
              className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#DCE6F0]/60 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3 flex gap-1.5">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  s <= step ? "bg-[#2585D8]" : "bg-[#DCE6F0]"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step Body */}
        <div className="p-5 space-y-4 min-h-[260px]">
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[#142D50]">
                <Ruler className="w-4 h-4 text-[#2585D8]" />
                <h3 className="text-sm font-semibold">What are the dimensions of your facility?</h3>
              </div>

              <div className="flex gap-2">
                {DIM_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setLength(preset.length);
                      setWidth(preset.width);
                    }}
                    className={`flex-1 py-2 px-3 rounded-lg border text-xs font-medium transition ${
                      length === preset.length && width === preset.width
                        ? "bg-[#EAF4FF] border-[#2585D8] text-[#142D50]"
                        : "bg-white border-[#DCE6F0] text-[#64748B] hover:bg-[#F0F6FC]"
                    }`}
                  >
                    <div className="font-semibold text-[#142D50]">{preset.label}</div>
                    <div className="text-[10px]">
                      {preset.length}m × {preset.width}m
                    </div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#64748B]">Length (m)</span>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={length}
                    onChange={(e) => setLength(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCE6F0] text-[#172B45] focus:outline-none focus:border-[#2585D8]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#64748B]">Width (m)</span>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={width}
                    onChange={(e) => setWidth(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCE6F0] text-[#172B45] focus:outline-none focus:border-[#2585D8]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#64748B]">Ceiling Height (m)</span>
                  <input
                    type="number"
                    min={2.6}
                    max={12}
                    step={0.1}
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value) || 3.5)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCE6F0] text-[#172B45] focus:outline-none focus:border-[#2585D8]"
                  />
                </label>
              </div>

              <div className="p-3 rounded-xl bg-[#EAF4FF] border border-[#D5E9FA] flex items-center justify-between text-xs">
                <span className="text-[#1D416B] font-medium">Total Bounding Footprint</span>
                <span className="font-mono font-bold text-[#142D50]">
                  {length}m × {width}m = {totalArea.toLocaleString()} m²
                </span>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#142D50]">
                  <FlaskConical className="w-4 h-4 text-[#2585D8]" />
                  <h3 className="text-sm font-semibold">
                    What medicines or chemical compositions are you manufacturing?
                  </h3>
                </div>
              </div>

              <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                {products.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Product name (e.g., Dolo-650)"
                      value={row.name}
                      onChange={(e) =>
                        setProducts((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p))
                        )
                      }
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE6F0] text-[#172B45] focus:outline-none focus:border-[#2585D8]"
                    />
                    <input
                      type="text"
                      placeholder="Base API (e.g., Paracetamol)"
                      value={row.api}
                      onChange={(e) =>
                        setProducts((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, api: e.target.value } : p))
                        )
                      }
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE6F0] text-[#172B45] focus:outline-none focus:border-[#2585D8]"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveProduct(idx)}
                      aria-label="Remove product"
                      className="p-1.5 text-[#64748B] hover:text-red-600 rounded transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleAddProduct}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2585D8] hover:text-[#1D416B]"
              >
                <Plus className="w-3.5 h-3.5" /> Add product / medicine
              </button>

              <label className="flex items-center gap-2 text-xs text-[#172B45] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareUpstream}
                  onChange={(e) => setShareUpstream(e.target.checked)}
                  className="rounded border-[#DCE6F0] text-[#2585D8]"
                />
                <span>Share upstream stages for identical base chemical compositions</span>
              </label>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#64748B]">Downstream divergences</div>
                <div className="flex flex-wrap gap-1.5">
                  {DIVERGENCE_OPTIONS.map((opt) => {
                    const active = divergences.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleItem(divergences, setDivergences, opt.id)}
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition ${
                          active
                            ? "bg-[#EAF4FF] border-[#2585D8] text-[#142D50]"
                            : "bg-white border-[#DCE6F0] text-[#64748B] hover:bg-[#F0F6FC]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[#142D50]">
                <Layers className="w-4 h-4 text-[#2585D8]" />
                <h3 className="text-sm font-semibold">
                  What kind of operations and product formats will this facility handle?
                </h3>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#64748B]">Product Formats</div>
                <div className="grid grid-cols-2 gap-2">
                  {FORMAT_OPTIONS.map((fmt) => {
                    const active = formats.includes(fmt.id);
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => toggleItem(formats, setFormats, fmt.id)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition ${
                          active
                            ? "bg-[#EAF4FF] border-[#2585D8] text-[#142D50]"
                            : "bg-white border-[#DCE6F0] text-[#64748B] hover:bg-[#F0F6FC]"
                        }`}
                      >
                        {fmt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#64748B]">Required Zones</div>
                <div className="flex flex-wrap gap-1.5">
                  {ZONE_OPTIONS.map((z) => {
                    const active = zones.includes(z);
                    return (
                      <button
                        key={z}
                        type="button"
                        onClick={() => toggleItem(zones, setZones, z)}
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition ${
                          active
                            ? "bg-[#142D50] border-[#142D50] text-white"
                            : "bg-white border-[#DCE6F0] text-[#64748B] hover:bg-[#F0F6FC]"
                        }`}
                      >
                        {z}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-5 py-3.5 border-t border-[#DCE6F0] bg-[#F4F7FB] flex items-center justify-between">
          <button
            type="button"
            onClick={() => (step === 1 ? onClose() : setStep((s) => (s - 1) as 1 | 2 | 3))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE6F0] bg-white text-xs font-medium text-[#172B45] hover:bg-[#F0F6FC] transition"
          >
            {step === 1 ? "Cancel" : <><ArrowLeft className="w-3.5 h-3.5" /> Back</>}
          </button>

          {step < 3 ? (
            <button
              type="button"
              disabled={step === 1 && !canProceedStep1}
              onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#2585D8] hover:bg-[#1D416B] disabled:opacity-50 text-white text-xs font-semibold transition"
            >
              Next <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#142D50] hover:bg-[#1D416B] text-white text-xs font-semibold transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#36C5E8]" /> Generate Facility Layout
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
