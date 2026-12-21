import React, { useEffect, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { useLayoutStore } from "../store/useLayoutStore";
import type { ComplianceResult } from "../types/layout";
import { evaluateCompliance } from "../utils/compliance";

export const CompliancePanel: React.FC = () => {
  const layout = useLayoutStore((s) => s.layout);
  const setSelection = useLayoutStore((s) => s.setSelection);
  const setHighlightedFromCompliance = useLayoutStore((s) => s.setHighlightedFromCompliance);

  const [results, setResults] = useState<ComplianceResult[]>([]);
  const [filter, setFilter] = useState<"ALL" | "FAIL" | "WARNING" | "PASS">("ALL");

  // Debounced live compliance evaluation
  useEffect(() => {
    if (!layout) {
      setResults([]);
      return;
    }
    const timer = setTimeout(() => {
      setResults(evaluateCompliance(layout));
    }, 150);
    return () => clearTimeout(timer);
  }, [layout]);

  const failCount = results.filter((r) => r.severity === "FAIL").length;
  const warnCount = results.filter((r) => r.severity === "WARNING").length;
  const passCount = results.filter((r) => r.severity === "PASS").length;

  const visible = results.filter((r) => filter === "ALL" || r.severity === filter);

  const handleClickResult = (res: ComplianceResult) => {
    setHighlightedFromCompliance(
      res.affectedRoomIds,
      res.affectedEquipmentIds,
      res.affectedFlowIds
    );
    if (res.affectedEquipmentIds.length > 0) {
      setSelection({ kind: "equipment", ids: res.affectedEquipmentIds });
    } else if (res.affectedRoomIds.length > 0) {
      setSelection({ kind: "room", ids: res.affectedRoomIds });
    } else if (res.affectedFlowIds.length > 0) {
      setSelection({ kind: "flow", ids: res.affectedFlowIds });
    }
  };

  return (
    <div className="flex flex-col h-full text-xs bg-[#F4F7FB]/50">
      <div className="p-2.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <span>
          <strong>Conceptual rule-based validation</strong> only — not regulatory certification
          (cGMP, EU GMP Annex 1, or ISO 14644).
        </span>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-4 gap-1 p-2 border-b border-[#DCE6F0] bg-[#FFFFFF]">
        <button
          type="button"
          onClick={() => setFilter("ALL")}
          className={`py-1 rounded-md text-center font-semibold transition ${
            filter === "ALL"
              ? "bg-[#EAF4FF] text-[#2585D8] border border-[#D5E9FA]"
              : "bg-[#F4F7FB] text-[#172B45] hover:bg-[#F0F6FC]"
          }`}
        >
          All ({results.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter("FAIL")}
          className={`py-1 rounded-md text-center font-semibold transition ${
            filter === "FAIL"
              ? "bg-red-100 text-red-700 border border-red-200"
              : "bg-[#F4F7FB] text-red-600 hover:bg-red-50"
          }`}
        >
          Fail ({failCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter("WARNING")}
          className={`py-1 rounded-md text-center font-semibold transition ${
            filter === "WARNING"
              ? "bg-amber-100 text-amber-800 border border-amber-200"
              : "bg-[#F4F7FB] text-amber-600 hover:bg-amber-50"
          }`}
        >
          Warn ({warnCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter("PASS")}
          className={`py-1 rounded-md text-center font-semibold transition ${
            filter === "PASS"
              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
              : "bg-[#F4F7FB] text-emerald-600 hover:bg-emerald-50"
          }`}
        >
          Pass ({passCount})
        </button>
      </div>

      {/* Results List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {visible.map((res) => {
          const isClickable =
            res.affectedRoomIds.length > 0 ||
            res.affectedEquipmentIds.length > 0 ||
            res.affectedFlowIds.length > 0;
          return (
            <button
              key={res.id}
              type="button"
              onClick={() => handleClickResult(res)}
              className={`w-full text-left p-2.5 rounded-lg border bg-[#FFFFFF] transition shadow-[0_1px_2px_rgba(20,45,80,0.03)] ${
                res.severity === "FAIL"
                  ? "border-red-300 hover:border-red-400"
                  : res.severity === "WARNING"
                  ? "border-amber-300 hover:border-amber-400"
                  : "border-[#DCE6F0] hover:border-emerald-400"
              } ${isClickable ? "cursor-pointer" : "cursor-default"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[#142D50]">
                  {res.severity === "FAIL" && (
                    <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  )}
                  {res.severity === "WARNING" && (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  {res.severity === "PASS" && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  )}
                  {res.title}
                </span>
                <span className="text-[10px] font-mono text-[#64748B]">{res.ruleId}</span>
              </div>
              <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed">{res.message}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
