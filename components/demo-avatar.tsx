import type { DemoRole } from "@/lib/types";

const palette = {
  employee: { bg: "#dff3ea", shirt: "#197a59", hair: "#563b2d", skin: "#e8b58d" },
  manager: { bg: "#e8eef7", shirt: "#274f70", hair: "#28221f", skin: "#d99b72" },
  ceo: { bg: "#f3eadf", shirt: "#743f38", hair: "#4c4039", skin: "#c9825e" },
};

export function DemoAvatar({ role, size = 38 }: { role: DemoRole; size?: number }) {
  const color = palette[role];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${role} demo avatar`} className="shrink-0 rounded-full">
      <circle cx="24" cy="24" r="24" fill={color.bg} />
      <path d="M8 46c1-10 7-15 16-15s15 5 16 15" fill={color.shirt} />
      <path d="M18 30h12l-1 7-5 3-5-3z" fill={color.skin} />
      <ellipse cx="24" cy="21" rx="10" ry="12" fill={color.skin} />
      <path d="M14 20c0-9 5-14 11-14 8 0 11 6 10 15-3-1-5-5-6-8-3 4-8 6-15 7z" fill={color.hair} />
      <circle cx="20" cy="22" r="1" fill="#24333b" /><circle cx="28" cy="22" r="1" fill="#24333b" />
      <path d="M21 27c2 1 4 1 6 0" fill="none" stroke="#8c4f43" strokeWidth="1.2" strokeLinecap="round" />
      {role === "manager" && <path d="M16 21h7m2 0h7m-9 0h2" stroke="#29465b" strokeWidth="1" fill="none" />}
      {role === "ceo" && <path d="M22 34l2 3 2-3 2 12h-8z" fill="#f4f6f7" />}
    </svg>
  );
}
