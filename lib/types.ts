export type TravelMode = "train" | "economy" | "business" | "virtual";
export type PolicyStatus = "Compliant" | "Review" | "Exception";
export type TripPurpose =
  | "Customer meeting"
  | "Conference"
  | "Partner visit"
  | "Internal"
  | "Enablement";

export interface Employee {
  id: string;
  name: string;
  businessUnit: string;
  role: string;
  annualBudgetKg: number;
  usedKg: number;
  committedKg: number;
}

export interface TripIntent {
  origin: string;
  destination: string;
  departureDate: string;
  arriveBy: string;
  purpose: TripPurpose;
  budget: number;
  travelers: number;
}

export interface RouteOptionEstimate {
  mode: TravelMode;
  basePrice: number;
  durationMin: number;
  earliestArrival?: string;
}

export interface City {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  region: "Europe" | "North America" | "Asia" | "Oceania";
  latitude: number;
  longitude: number;
  airportCode: string;
}

export interface FlightSegment {
  flightNumber: string;
  carrier: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  aircraft: string;
}

export interface ExampleFlightService {
  label: string;
  segments: FlightSegment[];
  bookingUrl: string;
  referenceUrl: string;
}

export interface DemoRoute {
  id: string;
  origin: string;
  destination: string;
  originCountry: string;
  destinationCountry: string;
  currency: "USD";
  distanceKm: number;
  regionType: "domestic" | "regional" | "intercontinental";
  flightDurationMin: number;
  estimateType?: "curated" | "modeled";
  exampleFlight?: ExampleFlightService;
  options: RouteOptionEstimate[];
}

export interface PolicyCheck {
  ruleId: string;
  label: string;
  status: PolicyStatus;
  detail: string;
}

export interface TravelOption {
  id: string;
  mode: TravelMode;
  label: string;
  cost: number;
  durationMin: number;
  emissionKg: number;
  policyStatus: PolicyStatus;
  policyChecks: PolicyCheck[];
  score: number;
  reason: string;
  tradeoff: string;
  source: "Curated demo estimate" | "Modeled demo estimate";
  flightService?: ExampleFlightService;
}

export type RequestStatus =
  | "Manager review"
  | "Approved"
  | "Changes requested";

export interface TravelRequest {
  id: string;
  employee: Employee;
  intent: TripIntent;
  selectedOption: TravelOption;
  lowestCarbonOption: TravelOption;
  allOptions: TravelOption[];
  status: RequestStatus;
  submittedAt: string;
  updatedAt: string;
  approvalSummary?: string;
}
