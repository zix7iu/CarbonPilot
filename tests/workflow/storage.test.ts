import { describe, expect, it } from "vitest";
import { createSeedWorkspace } from "@/lib/demo-seed";
import { loadWorkspace, persistWorkspace, resetDemoData, WORKSPACE_KEY, type StorageAdapter } from "@/lib/storage";

class MemoryStorage implements StorageAdapter {
  private data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}

describe("versioned Demo Workspace storage", () => {
  it("persists and restores requests, notifications and the selected role", () => {
    const storage = new MemoryStorage();
    const workspace = { ...createSeedWorkspace(), activeRole: "ceo" as const };
    persistWorkspace(workspace, storage);
    expect(loadWorkspace(storage)).toEqual(workspace);
  });

  it("seeds the approval workflow states when storage is empty", () => {
    const workspace = loadWorkspace(new MemoryStorage());
    expect(workspace.schemaVersion).toBe("2.1");
    expect(workspace.requests).toHaveLength(10);
    expect(new Set(workspace.requests.map((request) => request.status))).toEqual(new Set(["PENDING_MANAGER", "PENDING_CEO", "NEEDS_INFORMATION", "APPROVED", "REJECTED"]));
  });

  it("resets corrupted or modified demo data to the validated seed", () => {
    const storage = new MemoryStorage();
    storage.setItem(WORKSPACE_KEY, "{bad json");
    expect(loadWorkspace(storage).requests).toHaveLength(10);
    persistWorkspace({ ...createSeedWorkspace(), requests: [] }, storage);
    expect(resetDemoData(storage)).toEqual(createSeedWorkspace());
    expect(loadWorkspace(storage).requests).toHaveLength(10);
  });
});
