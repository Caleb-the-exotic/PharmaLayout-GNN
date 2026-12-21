import { EQUIPMENT_LIBRARY, ISO_COLORS } from "../config/pharmaConfig";
import type { CanonicalLayout } from "../types/layout";
import { computeRoomArea, getDoorPlanGeometry, getLayoutBounds } from "./geometry";

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportLayoutAsJson(layout: CanonicalLayout): void {
  const json = JSON.stringify(layout, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const safeName = layout.name.replace(/[^a-zA-Z0-9_-]+/g, "_");
  downloadBlob(blob, `${safeName}.json`);
}

export function buildFloorplanSvgString(layout: CanonicalLayout): string {
  const bounds = getLayoutBounds(layout.rooms);
  const pad = 2;
  const vbX = bounds.minX - pad;
  const vbY = bounds.minY - pad;
  const vbW = bounds.width + pad * 2;
  const vbH = bounds.height + pad * 2;

  const roomEls = layout.rooms
    .map((r) => {
      const iso = ISO_COLORS[r.isoClass];
      const cx = r.x + r.length / 2;
      const cy = r.y + r.width / 2;
      const area = computeRoomArea(r).toFixed(1);
      return `
      <g transform="rotate(${r.rotation} ${cx} ${cy})">
        <rect x="${r.x}" y="${r.y}" width="${r.length}" height="${r.width}" fill="${iso.fill}" stroke="${iso.stroke}" stroke-width="0.12" />
        <text x="${cx}" y="${cy - 0.35}" font-size="0.55" font-family="sans-serif" font-weight="bold" fill="#f1f5f9" text-anchor="middle">${escapeXml(r.name)}</text>
        <text x="${cx}" y="${cy + 0.25}" font-size="0.4" font-family="monospace" fill="#cbd5e1" text-anchor="middle">${r.length.toFixed(1)}x${r.width.toFixed(1)}m (${area} m²)</text>
        <text x="${cx}" y="${cy + 0.75}" font-size="0.38" font-family="monospace" fill="${iso.stroke}" text-anchor="middle">${r.isoClass} | ${r.pressurePa} Pa | Cap ${r.capacity}</text>
      </g>`;
    })
    .join("\n");

  const eqEls = layout.equipment
    .map((eq) => {
      const spec = EQUIPMENT_LIBRARY[eq.category];
      const cx = eq.x + eq.length / 2;
      const cy = eq.y + eq.width / 2;
      return `
      <g transform="rotate(${eq.rotation} ${cx} ${cy})">
        <rect x="${eq.x}" y="${eq.y}" width="${eq.length}" height="${eq.width}" fill="${spec?.color ?? "#38bdf8"}" fill-opacity="0.45" stroke="#e2e8f0" stroke-width="0.06" />
        <text x="${cx}" y="${cy + 0.12}" font-size="0.3" font-family="sans-serif" fill="#ffffff" text-anchor="middle">${escapeXml(eq.name)}</text>
      </g>`;
    })
    .join("\n");

  const doorEls = layout.doors
    .map((d) => {
      const room = layout.rooms.find((r) => r.id === d.roomId);
      if (!room) return "";
      const g = getDoorPlanGeometry(d, room);
      return `<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}" stroke="#fbbf24" stroke-width="0.16" />`;
    })
    .join("\n");

  const flowEls = layout.flowRoutes
    .map((f) => {
      if (f.points.length < 2) return "";
      const pts = f.points.map((p) => `${p.x},${p.y}`).join(" ");
      const color = f.type === "material" ? "#34d399" : "#f472b6";
      const dash = f.type === "personnel" ? 'stroke-dasharray="0.4 0.25"' : "";
      return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="0.14" ${dash} />`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="1600" height="${Math.round((1600 * vbH) / vbW)}" style="background:#0b0f17">
  ${roomEls}
  ${eqEls}
  ${doorEls}
  ${flowEls}
</svg>`;
}

export function exportLayoutAsSvg(layout: CanonicalLayout): void {
  const svgStr = buildFloorplanSvgString(layout);
  const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const safeName = layout.name.replace(/[^a-zA-Z0-9_-]+/g, "_");
  downloadBlob(blob, `${safeName}.svg`);
}

export async function exportLayoutAsPng(layout: CanonicalLayout): Promise<void> {
  const svgStr = buildFloorplanSvgString(layout);
  const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to rasterize SVG to PNG"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.width || 1600;
    canvas.height = img.height || 900;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.fillStyle = "#0b0f17";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png");
    });
    const safeName = layout.name.replace(/[^a-zA-Z0-9_-]+/g, "_");
    downloadBlob(pngBlob, `${safeName}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
