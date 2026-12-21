import React from "react";
import { Sparkles, Star, X } from "lucide-react";
import { useLayoutStore } from "../store/useLayoutStore";
import { evaluateCompliance } from "../utils/compliance";
import { formatArea } from "../utils/coordinates";
import { computeTotalArea, detectCrossFlowIntersections } from "../utils/geometry";

interface CompareModalProps {
  open: boolean;
  onClose: () => void;
}

export const CompareModal: React.FC<CompareModalProps> = ({ open, onClose }) => {
  const alternatives = useLayoutStore((s) => s.alternatives);
  const currentLayout = useLayoutStore((s) => s.layout);
  const displayUnit = useLayoutStore((s) => s.displayUnit);
  const loadLayoutById = useLayoutStore((s) => s.loadLayoutById);
  const markPreferred = useLayoutStore((s) => s.markPreferred);
  const generateNewAlternatives = useLayoutStore((s) => s.generateNewAlternatives);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#142D50]/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#FFFFFF] border border-[#DCE6F0] rounded-xl max-w-4xl w-full max-h-[85vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DCE6F0]">
          <div>
            <h2 className="text-sm font-semibold text-[#142D50]">
              Layout Alternatives Comparison (A / B / C)
            </h2>
            <p className="text-[11px] text-[#64748B]">
              Metrics are computed live from each alternative&apos;s canonical model.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {alternatives.length < 3 && (
              <button
                type="button"
                onClick={() => void generateNewAlternatives("Sterile & OSD Cleanroom Facility", 3)}
                className="px-3 py-1.5 rounded-lg bg-[#EAF4FF] text-[#2585D8] hover:bg-[#D5E9FA] text-xs font-semibold flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate 3 Alternatives
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close comparison"
              className="p-1.5 rounded-lg hover:bg-[#F0F6FC] text-[#64748B] hover:text-[#142D50]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-3 gap-4 bg-[#F4F7FB]">
          {alternatives.map((alt) => {
            const area = computeTotalArea(alt.rooms);
            const crossFlows = detectCrossFlowIntersections(alt.flowRoutes).length;
            const comp = evaluateCompliance(alt);
            const fails = comp.filter((c) => c.severity === "FAIL").length;
            const warns = comp.filter((c) => c.severity === "WARNING").length;
            const passes = comp.filter((c) => c.severity === "PASS").length;
            const clearanceIssues = comp.filter(
              (c) => c.ruleId === "RULE-CLEARANCE" && c.severity !== "PASS"
            ).length;
            const isActive = currentLayout?.id === alt.id;

            return (
              <div
                key={alt.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3 bg-[#FFFFFF] ${
                  isActive
                    ? "border-[#2585D8] ring-2 ring-[#EAF4FF]"
                    : "border-[#DCE6F0]"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#EAF4FF] text-[#2585D8] font-semibold text-xs">
                      Alt {alt.alternativeLabel ?? "?"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void markPreferred(alt.id)}
                      className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md border transition ${
                        alt.isPreferred
                          ? "bg-amber-50 border-amber-300 text-amber-700 font-medium"
                          : "border-[#DCE6F0] text-[#64748B] hover:bg-[#F0F6FC] hover:text-[#142D50]"
                      }`}
                    >
                      <Star className="w-3 h-3" />
                      {alt.isPreferred ? "Preferred" : "Mark Preferred"}
                    </button>
                  </div>

                  <div className="text-xs font-semibold text-[#172B45]">{alt.name}</div>

                  <dl className="grid grid-cols-2 gap-y-1.5 text-[11px] pt-2 border-t border-[#DCE6F0]">
                    <dt className="text-[#64748B]">Rooms</dt>
                    <dd className="text-right font-mono text-[#172B45] font-medium">
                      {alt.rooms.length}
                    </dd>

                    <dt className="text-[#64748B]">Equipment</dt>
                    <dd className="text-right font-mono text-[#172B45] font-medium">
                      {alt.equipment.length}
                    </dd>

                    <dt className="text-[#64748B]">Total Area</dt>
                    <dd className="text-right font-mono text-[#172B45] font-medium">
                      {formatArea(area, displayUnit, 1)}
                    </dd>

                    <dt className="text-[#64748B]">Cross-Flows</dt>
                    <dd
                      className={`text-right font-mono font-semibold ${
                        crossFlows > 0 ? "text-red-600" : "text-emerald-600"
                      }`}
                    >
                      {crossFlows}
                    </dd>

                    <dt className="text-[#64748B]">Clearance Issues</dt>
                    <dd
                      className={`text-right font-mono font-semibold ${
                        clearanceIssues > 0 ? "text-amber-600" : "text-emerald-600"
                      }`}
                    >
                      {clearanceIssues}
                    </dd>

                    <dt className="text-[#64748B]">Checks (P / W / F)</dt>
                    <dd className="text-right font-mono font-semibold">
                      <span className="text-emerald-600">{passes}</span> /{" "}
                      <span className="text-amber-600">{warns}</span> /{" "}
                      <span className="text-red-600">{fails}</span>
                    </dd>
                  </dl>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void loadLayoutById(alt.id);
                    onClose();
                  }}
                  className={`w-full py-2 rounded-lg text-xs font-semibold transition ${
                    isActive
                      ? "bg-[#2585D8] text-white"
                      : "bg-[#F4F7FB] hover:bg-[#EAF4FF] text-[#142D50] border border-[#DCE6F0]"
                  }`}
                >
                  {isActive ? "Active in Editor" : "Open in Editor"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
