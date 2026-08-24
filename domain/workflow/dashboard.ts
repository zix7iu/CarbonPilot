import { z } from "zod";
import { travelRequestSchema } from "./contracts";

export const dashboardMetricsInputSchema = z.object({ requests: z.array(travelRequestSchema) });
export const dashboardMetricsOutputSchema = z.object({
  approvedTrips: z.number().int().nonnegative(), totalEmissionsKg: z.number().nonnegative(),
  avoidedEmissionsKg: z.number().nonnegative(), railAdoptionRate: z.number().min(0).max(1),
  departmentCarbonBudgetUsage: z.number().min(0), recentApprovedTrips: z.array(travelRequestSchema),
});

export const departmentCarbonInputSchema = z.object({
  requests: z.array(travelRequestSchema),
  department: z.string().min(1),
  employeeId: z.string().min(1),
  quarterLabel: z.string().min(1),
  quarterBudgetKg: z.number().positive(),
  otherEmployeesUsedKg: z.number().nonnegative(),
  headcount: z.number().int().positive(),
});

export const departmentCarbonOutputSchema = z.object({
  department: z.string(), quarterLabel: z.string(), headcount: z.number().int().positive(),
  quarterBudgetKg: z.number().positive(), usedKg: z.number().nonnegative(), remainingKg: z.number(),
  usageRate: z.number().nonnegative(), otherEmployeesUsedKg: z.number().nonnegative(),
  employeeApprovedKg: z.number().nonnegative(), pendingPipelineKg: z.number().nonnegative(),
  projectedRemainingKg: z.number(), approvedTrips: z.number().int().nonnegative(),
});

export function calculateWorkflowDashboard(rawInput: z.input<typeof dashboardMetricsInputSchema>) {
  const { requests } = dashboardMetricsInputSchema.parse(rawInput);
  const approved = requests.filter((request) => request.status === "APPROVED");
  const totalEmissionsKg = approved.reduce((sum, request) => sum + request.selectedOption.emissionKg, 0);
  const avoidedEmissionsKg = approved.reduce((sum, request) => {
    const highest = Math.max(...request.allOptions.map((option) => option.emissionKg));
    return sum + Math.max(0, highest - request.selectedOption.emissionKg);
  }, 0);
  const railTrips = approved.filter((request) => request.selectedOption.mode === "train").length;
  const employee = approved[0]?.employee;
  const departmentCarbonBudgetUsage = employee
    ? (employee.usedKg + employee.committedKg + totalEmissionsKg) / employee.annualBudgetKg
    : 0;
  return dashboardMetricsOutputSchema.parse({
    approvedTrips: approved.length, totalEmissionsKg: Number(totalEmissionsKg.toFixed(1)),
    avoidedEmissionsKg: Number(avoidedEmissionsKg.toFixed(1)), railAdoptionRate: approved.length ? railTrips / approved.length : 0,
    departmentCarbonBudgetUsage, recentApprovedTrips: [...approved].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
  });
}

export function calculateDepartmentCarbonDashboard(rawInput: z.input<typeof departmentCarbonInputSchema>) {
  const input = departmentCarbonInputSchema.parse(rawInput);
  const departmentRequests = input.requests.filter((request) => request.employee.businessUnit === input.department);
  const approved = departmentRequests.filter((request) => request.status === "APPROVED");
  const employeeApprovedKg = approved
    .filter((request) => request.employee.id === input.employeeId)
    .reduce((sum, request) => sum + request.selectedOption.emissionKg, 0);
  const pendingPipelineKg = departmentRequests
    .filter((request) => request.status === "PENDING_MANAGER" || request.status === "PENDING_CEO")
    .reduce((sum, request) => sum + request.selectedOption.emissionKg, 0);
  const usedKg = input.otherEmployeesUsedKg + employeeApprovedKg;
  return departmentCarbonOutputSchema.parse({
    department: input.department,
    quarterLabel: input.quarterLabel,
    headcount: input.headcount,
    quarterBudgetKg: input.quarterBudgetKg,
    usedKg: Number(usedKg.toFixed(1)),
    remainingKg: Number((input.quarterBudgetKg - usedKg).toFixed(1)),
    usageRate: usedKg / input.quarterBudgetKg,
    otherEmployeesUsedKg: input.otherEmployeesUsedKg,
    employeeApprovedKg: Number(employeeApprovedKg.toFixed(1)),
    pendingPipelineKg: Number(pendingPipelineKg.toFixed(1)),
    projectedRemainingKg: Number((input.quarterBudgetKg - usedKg - pendingPipelineKg).toFixed(1)),
    approvedTrips: approved.length,
  });
}
