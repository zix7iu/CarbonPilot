import fs from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";

const inputPath = path.resolve(process.argv[2] ?? "docs/Travel_Data_With_Emissions.xlsx");
const outputPath = path.resolve(process.argv[3] ?? "data/insights.json");
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(inputPath);
const sheet = workbook.worksheets[0];
if (!sheet) throw new Error("Workbook does not contain a worksheet.");

const header = new Map();
sheet.getRow(1).eachCell((cell, column) => header.set(String(cell.value), column));
const required = [
  "DepartureLocationCity",
  "ArrivalLocationCity",
  "ShippingTypeDescription",
  "Purpose",
  "OutOfPolicy",
  "BusinessUnit",
  "CarbonEmission_kgCO2e",
];
for (const field of required) {
  if (!header.has(field)) throw new Error(`Missing required column: ${field}`);
}

const modes = new Map();
const businessUnits = new Map();
const routes = new Map();
const cohorts = {
  businessOnly: { trips: 0, emissionsKg: 0 },
  virtualOnly: { trips: 0, emissionsKg: 0 },
  overlap: { trips: 0, emissionsKg: 0 },
};
let totalTrips = 0;
let totalEmissionsKg = 0;
let outOfPolicyTrips = 0;

const cleanCity = (value) => String(value ?? "Unknown").replaceAll("SÃ£o Paulo", "São Paulo");
const add = (map, key, emissionKg) => {
  const current = map.get(key) ?? { name: key, trips: 0, emissionsKg: 0 };
  current.trips += 1;
  current.emissionsKg += emissionKg;
  map.set(key, current);
};

for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
  const row = sheet.getRow(rowNumber);
  const value = (name) => row.getCell(header.get(name)).value;
  const departureCity = value("DepartureLocationCity");
  const arrivalCity = value("ArrivalLocationCity");
  const rawMode = value("ShippingTypeDescription");
  if (departureCity == null && arrivalCity == null && rawMode == null) continue;
  const emissionKg = Number(value("CarbonEmission_kgCO2e")) || 0;
  const mode = String(rawMode ?? "Unknown");
  const purpose = String(value("Purpose") ?? "Unknown");
  const businessUnit = String(value("BusinessUnit") ?? "Unknown");
  const route = `${cleanCity(departureCity)} → ${cleanCity(arrivalCity)}`;
  const isBusiness = mode === "Business Class Flight";
  const isVirtual = purpose === "Internal Business Trip" || purpose === "Enablement";

  totalTrips += 1;
  totalEmissionsKg += emissionKg;
  if (String(value("OutOfPolicy")) === "Yes") outOfPolicyTrips += 1;
  add(modes, mode, emissionKg);
  add(businessUnits, businessUnit, emissionKg);
  add(routes, route, emissionKg);

  if (isBusiness && isVirtual) {
    cohorts.overlap.trips += 1;
    cohorts.overlap.emissionsKg += emissionKg;
  } else if (isBusiness) {
    cohorts.businessOnly.trips += 1;
    cohorts.businessOnly.emissionsKg += emissionKg;
  } else if (isVirtual) {
    cohorts.virtualOnly.trips += 1;
    cohorts.virtualOnly.emissionsKg += emissionKg;
  }
}

const sorted = (map, limit) =>
  [...map.values()]
    .sort((a, b) => b.emissionsKg - a.emissionsKg)
    .slice(0, limit)
    .map((item) => ({ ...item, emissionsKg: Number(item.emissionsKg.toFixed(3)) }));

const result = {
  meta: {
    source: path.basename(inputPath),
    label: "Demo using synthetic and anonymized data",
    generatedAt: new Date().toISOString(),
    methodology:
      "Aggregated locally from the source workbook. Scenario controls are applied sequentially at cohort level to prevent double counting.",
  },
  summary: {
    totalTrips,
    totalEmissionsKg: Number(totalEmissionsKg.toFixed(3)),
    outOfPolicyTrips,
    outOfPolicyRate: Number((outOfPolicyTrips / totalTrips).toFixed(8)),
  },
  byMode: sorted(modes, modes.size),
  byBusinessUnit: sorted(businessUnits, businessUnits.size),
  topRoutes: sorted(routes, 10),
  scenario: {
    economyResidualFactor: 0.55,
    cohorts: Object.fromEntries(
      Object.entries(cohorts).map(([key, value]) => [
        key,
        { trips: value.trips, emissionsKg: Number(value.emissionsKg.toFixed(3)) },
      ]),
    ),
  },
};

await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
console.log(
  `Aggregated ${totalTrips.toLocaleString()} rows: ${(totalEmissionsKg / 1000).toFixed(3)} tCO2e, ${outOfPolicyTrips.toLocaleString()} out of policy.`,
);
