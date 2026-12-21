import type {
  AIConversation,
  AIJobStatus,
  CopilotResponse,
} from "../types/ai";
import type { CanonicalLayout } from "../types/layout";
import { adaptToCanonicalLayout } from "../utils/adapter";

const AI_BASE = "/api/ai";
const DEFAULT_TIMEOUT_MS = 20000;
const JOB_START_TIMEOUT_MS = 35000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Request timed out waiting for the backend API. Please try again.");
    }
    throw new Error(
      "Cannot reach the PharmaLayout backend API. Ensure the backend server is running on port 8000."
    );
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as {
      detail?: string | Array<{ loc?: Array<string | number>; msg?: string }>;
    };
    if (typeof data.detail === "string" && data.detail.trim()) {
      return data.detail;
    }
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      return data.detail
        .map((item) => {
          const path = Array.isArray(item.loc) ? item.loc.slice(1).join(".") : "";
          return path ? `${path}: ${item.msg ?? "invalid"}` : item.msg ?? "Validation error";
        })
        .join("; ");
    }
    return `HTTP ${res.status} ${res.statusText}`;
  } catch {
    return `HTTP ${res.status} ${res.statusText}`;
  }
}

function normalizeCopilotResponse(raw: CopilotResponse): CopilotResponse {
  return {
    ...raw,
    layout: raw.layout ? adaptToCanonicalLayout(raw.layout) : null,
    alternatives: (raw.alternatives ?? []).map((alt) => ({
      ...alt,
      layout: adaptToCanonicalLayout(alt.layout),
    })),
  };
}

export async function fetchAIStatus(): Promise<{
  groq_env_configured: boolean;
  default_model: string;
}> {
  const res = await fetchWithTimeout(`${AI_BASE}/status`);
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as { groq_env_configured: boolean; default_model: string };
}

export async function startCopilotJob(
  prompt: string,
  conversationId: string | null,
  currentLayout: CanonicalLayout | null,
  groqApiKey?: string | null,
  groqModel?: string | null,
  facilityDims?: { length: number; width: number; height?: number } | null
): Promise<string> {
  const res = await fetchWithTimeout(
    `${AI_BASE}/jobs`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        conversation_id: conversationId,
        current_layout: currentLayout,
        groq_api_key: groqApiKey || null,
        groq_model: groqModel || null,
        facility_length: facilityDims?.length ?? null,
        facility_width: facilityDims?.width ?? null,
        facility_height: facilityDims?.height ?? null,
      }),
    },
    JOB_START_TIMEOUT_MS
  );
  if (!res.ok) throw new Error(await parseError(res));
  const body = (await res.json()) as { job_id?: string };
  if (!body.job_id) {
    throw new Error("Backend did not return a valid job identifier.");
  }
  return body.job_id;
}

export async function getCopilotJobStatus(jobId: string): Promise<AIJobStatus> {
  const res = await fetchWithTimeout(`${AI_BASE}/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as AIJobStatus;
  if (data.result) {
    data.result = normalizeCopilotResponse(data.result);
  }
  return data;
}

export async function listAIConversations(): Promise<AIConversation[]> {
  const res = await fetchWithTimeout(`${AI_BASE}/conversations`);
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as AIConversation[];
}

export async function createAIConversation(): Promise<AIConversation> {
  const res = await fetchWithTimeout(`${AI_BASE}/conversations`, { method: "POST" });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as AIConversation;
}

export async function getAIConversation(id: string): Promise<AIConversation> {
  const res = await fetchWithTimeout(`${AI_BASE}/conversations/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as AIConversation;
}

export async function deleteAIConversation(id: string): Promise<void> {
  const res = await fetchWithTimeout(`${AI_BASE}/conversations/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(await parseError(res));
}
