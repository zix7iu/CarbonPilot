import { departmentCarbonInputSchema } from "@/domain/workflow/dashboard";

export const SALES_CARBON_CONTEXT = departmentCarbonInputSchema.omit({ requests: true }).parse({
  department: "Sales",
  employeeId: "emp-noah",
  quarterLabel: "Q3 2026",
  quarterBudgetKg: 24_000,
  otherEmployeesUsedKg: 12_480,
  headcount: 28,
});
