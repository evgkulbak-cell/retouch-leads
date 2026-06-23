import type { Lead, LeadFilters, LeadStatus, SourceSummary } from "./types";

const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:4310";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...init?.headers
    },
    ...init
  });

  if (!response.ok) {
    throw new Error(`API ${response.status}: ${await response.text()}`);
  }

  return response.json() as Promise<T>;
}

export async function fetchLeads(filters: LeadFilters): Promise<Lead[]> {
  const params = new URLSearchParams();

  if (filters.search) {
    params.set("search", filters.search);
  }

  if (filters.status !== "all") {
    params.set("status", filters.status);
  }

  if (filters.language !== "all") {
    params.set("language", filters.language);
  }

  if (filters.sourceId !== "all") {
    params.set("sourceId", filters.sourceId);
  }

  if (filters.minScore > 0) {
    params.set("minScore", String(filters.minScore));
  }

  const suffix = params.toString() ? `?${params.toString()}` : "";
  const payload = await request<{ total: number; items: Lead[] }>(`/leads${suffix}`);
  return payload.items;
}

export async function fetchSources(): Promise<SourceSummary[]> {
  const payload = await request<{ items: SourceSummary[] }>("/sources");
  return payload.items;
}

export async function collectDemo(): Promise<Lead[]> {
  const payload = await request<{ collected: number; imported: number; updated: number; items: Lead[] }>(
    "/admin/collect/demo",
    {
    method: "POST",
    body: JSON.stringify({})
    }
  );
  return payload.items;
}

export async function claimLead(id: string, studentName: string): Promise<Lead> {
  const payload = await request<{ item: Lead }>(`/leads/${id}/claim`, {
    method: "POST",
    body: JSON.stringify({ studentName })
  });
  return payload.item;
}

export async function updateLeadStatus(id: string, status: LeadStatus): Promise<Lead> {
  const payload = await request<{ item: Lead }>(`/leads/${id}/status`, {
    method: "POST",
    body: JSON.stringify({ status })
  });
  return payload.item;
}
