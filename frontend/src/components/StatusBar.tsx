import React from "react";
import { useLayoutStore } from "../store/useLayoutStore";
import { formatLength } from "../utils/coordinates";

export const StatusBar: React.FC = () => {
  const layout = useLayoutStore((s) => s.layout);
  const saveStatus = useLayoutStore((s) => s.saveStatus);
  const saveError = useLayoutStore((s) => s.saveError);
  const displayUnit = useLayoutStore((s) => s.displayUnit);
  const cursorMeters = useLayoutStore((s) => s.cursorMeters);
  const zoom2D = useLayoutStore((s) => s.zoom2D);
  const selection = useLayoutStore((s) => s.selection);

  return (
    <footer className="h-6 bg-[#FFFFFF] border-t border-[#DCE6F0] px-3 flex items-center justify-between text-[11px] text-[#64748B] shrink-0">
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1.5 font-medium text-[#172B45]">
          <span
            className={`w-2 h-2 rounded-full ${
              saveStatus === "saved"
                ? "bg-emerald-500"
                : saveStatus === "saving"
                ? "bg-amber-500 animate-pulse"
                : saveStatus === "error"
                ? "bg-red-500"
                : "bg-[#2585D8]"
            }`}
          />
          {saveStatus === "saved" && "Saved"}
          {saveStatus === "saving" && "Saving..."}
          {saveStatus === "unsaved" && "Unsaved changes"}
          {saveStatus === "error" && (
            <span className="text-red-600">Save error: {saveError ?? "Backend failed"}</span>
          )}
        </span>

        {layout && (
          <span className="hidden sm:inline text-[#64748B]">
            {layout.rooms.length} rooms · {layout.equipment.length} equipment ·{" "}
            {layout.doors.length} doors
          </span>
        )}
      </div>

      <div className="flex items-center gap-4 font-mono">
        <span>
          Sel: {selection ? `${selection.kind} (${selection.ids.length})` : "none"}
        </span>
        <span>
          Cursor:{" "}
          {cursorMeters
            ? `${formatLength(cursorMeters.x, displayUnit, 2)}, ${formatLength(
                cursorMeters.y,
                displayUnit,
                2
              )}`
            : "—"}
        </span>
        <span>Zoom: {Math.round((zoom2D / 26) * 100)}%</span>
        <span className="font-semibold text-[#142D50]">Units: {displayUnit}</span>
      </div>
    </footer>
  );
};
