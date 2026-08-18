import type { TravelRequest } from "@/lib/types";

const REQUESTS_KEY = "carbonpilot.requests.v1";
const ACTIVE_KEY = "carbonpilot.activeRequest.v1";

export function getRequests(): TravelRequest[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(REQUESTS_KEY) ?? "[]") as TravelRequest[];
  } catch {
    return [];
  }
}

export function getActiveRequest(): TravelRequest | null {
  if (typeof window === "undefined") return null;
  const activeId = localStorage.getItem(ACTIVE_KEY);
  return getRequests().find((request) => request.id === activeId) ?? getRequests()[0] ?? null;
}

export function saveRequest(request: TravelRequest) {
  const requests = getRequests();
  const next = [request, ...requests.filter((item) => item.id !== request.id)];
  localStorage.setItem(REQUESTS_KEY, JSON.stringify(next));
  localStorage.setItem(ACTIVE_KEY, request.id);
}

export function updateRequest(request: TravelRequest) {
  saveRequest(request);
}

export function resetDemoData() {
  localStorage.removeItem(REQUESTS_KEY);
  localStorage.removeItem(ACTIVE_KEY);
}
