import type { CanonicalLayout, LayoutSummary } from "../types/layout";
import { adaptToCanonicalLayout } from "../utils/adapter";

const API_BASE = "/api";

async function parseError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: string };
    return data.detail ?? `HTTP ${res.status} ${res.statusText}`;
  } catch {
    return `HTTP ${res.status} ${res.statusText}`;
  }
}

export async function fetchHealth(): Promise<{ status: string; ifcopenshell_available: boolean }> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as { status: string; ifcopenshell_available: boolean };
}

export async function listLayouts(): Promise<LayoutSummary[]> {
  const res = await fetch(`${API_BASE}/layouts`);
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as LayoutSummary[];
}

export async function getLayout(id: string): Promise<CanonicalLayout> {
  const res = await fetch(`${API_BASE}/layouts/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(await parseError(res));
  const raw = await res.json();
  return adaptToCanonicalLayout(raw);
}

export async function generateAlternatives(
  facilityName = "Sterile & OSD Cleanroom Facility",
  count = 3
): Promise<CanonicalLayout[]> {
  const res = await fetch(`${API_BASE}/layouts/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ facilityName, count }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  const rawList = (await res.json()) as unknown[];
  return rawList.map((item) => adaptToCanonicalLayout(item));
}

export async function createLayout(
  layout: CanonicalLayout,
  sourceType: "generated" | "user" | "imported" = "user"
): Promise<CanonicalLayout> {
  const res = await fetch(`${API_BASE}/layouts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ layout, sourceType }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return adaptToCanonicalLayout(await res.json());
}

export async function saveLayout(layout: CanonicalLayout): Promise<CanonicalLayout> {
  const res = await fetch(`${API_BASE}/layouts/${encodeURIComponent(layout.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(layout),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return adaptToCanonicalLayout(await res.json());
}

export async function duplicateLayout(id: string): Promise<CanonicalLayout> {
  const res = await fetch(`${API_BASE}/layouts/${encodeURIComponent(id)}/duplicate`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return adaptToCanonicalLayout(await res.json());
}

export async function resetLayout(id: string): Promise<CanonicalLayout> {
  const res = await fetch(`${API_BASE}/layouts/${encodeURIComponent(id)}/reset`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return adaptToCanonicalLayout(await res.json());
}

export async function deleteLayout(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/layouts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function markPreferredLayout(id: string): Promise<CanonicalLayout> {
  const res = await fetch(`${API_BASE}/layouts/${encodeURIComponent(id)}/preferred`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return adaptToCanonicalLayout(await res.json());
}

export async function exportIfcFile(
  id: string
): Promise<{ blob: Blob; filename: string; verification: Record<string, unknown> | null }> {
  const res = await fetch(`${API_BASE}/layouts/${encodeURIComponent(id)}/export/ifc`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(await parseError(res));
  }
  const blob = await res.blob();
  const disp = res.headers.get("Content-Disposition") ?? "";
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : `${id}.ifc`;
  const verHeader = res.headers.get("X-IFC-Verification");
  let verification: Record<string, unknown> | null = null;
  if (verHeader) {
    try {
      verification = JSON.parse(verHeader) as Record<string, unknown>;
    } catch {
      verification = null;
    }
  }
  return { blob, filename, verification };
}
