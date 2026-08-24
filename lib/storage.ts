import { demoWorkspaceSchema, travelRequestSchema, type DemoWorkspace } from "@/domain/workflow/contracts";
import { createSeedWorkspace } from "@/lib/demo-seed";
import type { TravelRequest } from "@/lib/types";

export const WORKSPACE_KEY = "carbonpilot.demoWorkspace.v2";
const LEGACY_REQUESTS_KEY = "carbonpilot.requests.v1";
const LEGACY_ACTIVE_KEY = "carbonpilot.activeRequest.v1";
export const WORKSPACE_EVENT = "carbonpilot:workspace-change";

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function browserStorage(): StorageAdapter | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

export function loadWorkspace(storage: StorageAdapter | null = browserStorage()) {
  if (!storage) return createSeedWorkspace();
  const raw = storage.getItem(WORKSPACE_KEY);
  if (raw) {
    try { return demoWorkspaceSchema.parse(JSON.parse(raw)); } catch { /* reseed invalid local demo data */ }
  }
  const seeded = createSeedWorkspace();
  storage.setItem(WORKSPACE_KEY, JSON.stringify(seeded));
  return seeded;
}

export function persistWorkspace(workspace: DemoWorkspace, storage: StorageAdapter | null = browserStorage()) {
  const parsed = demoWorkspaceSchema.parse(workspace);
  storage?.setItem(WORKSPACE_KEY, JSON.stringify(parsed));
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(WORKSPACE_EVENT));
  return parsed;
}

export function resetDemoData(storage: StorageAdapter | null = browserStorage()) {
  storage?.removeItem(WORKSPACE_KEY);
  storage?.removeItem(LEGACY_REQUESTS_KEY);
  storage?.removeItem(LEGACY_ACTIVE_KEY);
  const seeded = createSeedWorkspace();
  storage?.setItem(WORKSPACE_KEY, JSON.stringify(seeded));
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(WORKSPACE_EVENT));
  return seeded;
}

export function getRequests() { return loadWorkspace().requests; }
export function getActiveRequest(): TravelRequest | null {
  const workspace = loadWorkspace();
  return workspace.requests.find((request) => request.id === workspace.activeRequestId) ?? workspace.requests[0] ?? null;
}
export function saveRequest(rawRequest: TravelRequest) {
  const request = travelRequestSchema.parse(rawRequest);
  const workspace = loadWorkspace();
  return persistWorkspace({ ...workspace, activeRequestId: request.id, requests: [request, ...workspace.requests.filter((item) => item.id !== request.id)] });
}
export const updateRequest = saveRequest;
