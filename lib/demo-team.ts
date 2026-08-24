import { demoPersonSchema } from "@/domain/workflow/contracts";

export const DEMO_TEAM = demoPersonSchema.array().parse([
  { id: "demo-alex", name: "Alex Morgan", role: "employee", title: "Sales Account Director", initials: "AM" },
  { id: "demo-maya", name: "Maya Chen", role: "manager", title: "Department Manager", initials: "MC" },
  { id: "demo-jordan", name: "Jordan Lee", role: "ceo", title: "Chief Executive Officer", initials: "JL" },
]);

export function personForRole(role: "employee" | "manager" | "ceo") {
  return DEMO_TEAM.find((person) => person.role === role)!;
}
