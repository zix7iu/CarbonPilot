"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { transitionTravelRequest } from "@/domain/workflow/approval-workflow";
import { demoWorkspaceSchema, travelRequestSchema, type DemoWorkspace } from "@/domain/workflow/contracts";
import { personForRole } from "@/lib/demo-team";
import { loadWorkspace, persistWorkspace, resetDemoData, WORKSPACE_EVENT } from "@/lib/storage";
import type { DemoRole, RejectionReason, TravelRequest, WorkflowAction } from "@/lib/types";

function uniqueId(prefix: string) {
  return `${prefix}-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`;
}

type WorkspaceContextValue = {
  workspace: DemoWorkspace;
  hydrated: boolean;
  switchRole(role: DemoRole): void;
  selectRequest(requestId: string): void;
  submitRequest(request: TravelRequest): void;
  act(input: { requestId: string; action: WorkflowAction; reason?: RejectionReason; note?: string }): TravelRequest;
  markNotificationRead(notificationId: string): void;
  reset(): void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function DemoWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [workspace, setWorkspace] = useState<DemoWorkspace>(() => demoWorkspaceSchema.parse(loadWorkspace(null)));
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const sync = () => setWorkspace(loadWorkspace());
    const timer = window.setTimeout(() => { sync(); setHydrated(true); }, 0);
    window.addEventListener(WORKSPACE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.clearTimeout(timer); window.removeEventListener(WORKSPACE_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);

  const commit = (next: DemoWorkspace) => {
    const parsed = persistWorkspace(next);
    setWorkspace(parsed);
    return parsed;
  };

  const value = useMemo<WorkspaceContextValue>(() => ({
    workspace, hydrated,
    switchRole: (role) => commit({ ...workspace, activeRole: role }),
    selectRequest: (requestId) => commit({ ...workspace, activeRequestId: requestId }),
    submitRequest: (rawRequest) => {
      const request = travelRequestSchema.parse(rawRequest);
      const actor = personForRole("employee");
      const transitioned = transitionTravelRequest({
        request, actorId: actor.id, actorRole: actor.role, action: "SUBMIT",
        timestamp: new Date().toISOString(), auditId: uniqueId("audit"), notificationId: uniqueId("notification"),
      });
      commit({
        ...workspace, activeRequestId: transitioned.request.id,
        requests: [transitioned.request, ...workspace.requests.filter((item) => item.id !== transitioned.request.id)],
        notifications: transitioned.notification ? [transitioned.notification, ...workspace.notifications] : workspace.notifications,
      });
    },
    act: ({ requestId, action, reason, note }) => {
      const request = workspace.requests.find((item) => item.id === requestId);
      if (!request) throw new Error("The request could not be found.");
      const actor = personForRole(workspace.activeRole);
      const transitioned = transitionTravelRequest({
        request, actorId: actor.id, actorRole: actor.role, action, reason, note,
        timestamp: new Date().toISOString(), auditId: uniqueId("audit"), notificationId: uniqueId("notification"),
      });
      commit({
        ...workspace, activeRequestId: transitioned.request.id,
        requests: workspace.requests.map((item) => item.id === requestId ? transitioned.request : item),
        notifications: transitioned.notification ? [transitioned.notification, ...workspace.notifications] : workspace.notifications,
      });
      return transitioned.request;
    },
    markNotificationRead: (notificationId) => commit({
      ...workspace,
      notifications: workspace.notifications.map((notification) => notification.id === notificationId && !notification.readAt
        ? { ...notification, readAt: new Date().toISOString() }
        : notification),
    }),
    reset: () => setWorkspace(resetDemoData()),
  }), [workspace, hydrated]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useDemoWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useDemoWorkspace must be used inside DemoWorkspaceProvider.");
  return context;
}
