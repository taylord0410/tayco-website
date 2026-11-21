import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Investor & Portfolio Property Turnovers | TAYCO LLC",
  description:
    "Partner with TAYCO LLC for REO rehabs, multifamily CapEx renovations, and turnkey property improvements across Wisconsin and Illinois.",
};

export default function InvestorLayout({ children }: { children: ReactNode }) {
  return children;
}
