"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDemoWorkspace } from "@/components/demo-workspace-provider";

export function DemoNotifications() {
  const { workspace, markNotificationRead, selectRequest } = useDemoWorkspace();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const notifications = workspace.notifications.filter((item) => item.recipientRole === workspace.activeRole);
  const unread = notifications.filter((item) => !item.readAt).length;
  return <div className="relative"><button type="button" onClick={() => setOpen((value) => !value)} aria-label={`${unread} unread demo notifications`} className="relative grid size-10 place-items-center rounded-xl border border-[#d5e2dd] bg-white text-[#446274] hover:bg-[#f5f8f7]"><Bell size={17} />{unread > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-[#b64c40] px-1 text-[10px] font-bold leading-5 text-white">{unread}</span>}</button>{open && <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[min(340px,calc(100vw-24px))] rounded-2xl border border-[#d7e3df] bg-white p-3 shadow-[0_18px_50px_rgba(24,55,43,.16)]"><div className="flex items-center justify-between"><p className="text-sm font-bold">Demo notifications</p><span className="text-[10px] font-bold uppercase text-[#748691]">{unread} unread</span></div><div className="mt-2 max-h-80 space-y-1 overflow-auto">{notifications.length ? notifications.map((notification) => <button key={notification.id} type="button" onClick={() => { markNotificationRead(notification.id); selectRequest(notification.requestId); setOpen(false); router.push("/approval"); }} className={`w-full rounded-xl p-3 text-left ${notification.readAt ? "bg-white" : "bg-[#edf8f3]"}`}><p className="text-xs font-bold text-[#17354a]">{notification.title}</p><p className="mt-1 text-[11px] leading-4 text-[#667b88]">{notification.message}</p></button>) : <p className="rounded-xl bg-[#f5f8f7] p-4 text-xs text-[#71838f]">No notifications for this role.</p>}</div></div>}</div>;
}
