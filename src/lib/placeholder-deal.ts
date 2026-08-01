export type Recommendation = "Buy" | "Consider" | "Pass";

export interface DealAnalysis {
  propertyName: string;
  location: string;
  purchasePrice: string;
  capRate: string;
  noi: string;
  occupancy: string;
  yearBuilt: string;
  irr?: string;
  equityMultiple?: string;
  risks: string[];
  summary: string;
  recommendation: Recommendation;
}

export const placeholderDeal: DealAnalysis = {
  propertyName: "Harborview Logistics Center",
  location: "Charlotte, NC",
  purchasePrice: "$42,500,000",
  capRate: "6.4%",
  noi: "$2,720,000",
  occupancy: "93.5%",
  yearBuilt: "2016",
  irr: "16.8%",
  equityMultiple: "1.94x",
  risks: [
    "Two tenants representing 38% of NOI have leases expiring within 24 months.",
    "Submarket delivering 1.4M SF of competing industrial supply through 2027.",
    "Underwritten rent growth of 4.5% exceeds the 10-year submarket average.",
    "Deferred roof and HVAC capital estimated at $1.1M is not fully reserved.",
    "Floating-rate debt exposes the deal to refinancing risk at exit.",
  ],
  summary:
    "Harborview Logistics Center is a 2016-vintage, 312,000 SF Class A distribution asset positioned along the I-85 corridor with strong last-mile access. In-place rents sit roughly 11% below market, offering mark-to-market upside as the 2027 rollover is captured. Going-in yield of 6.4% is accretive to the fund's 5.9% cost of capital, and the projected 16.8% IRR with a 1.94x equity multiple clears the target return threshold. The primary underwriting sensitivity is near-term lease rollover concentration against a supply-heavy submarket.",
  recommendation: "Buy",
};