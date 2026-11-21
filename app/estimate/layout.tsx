import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Request a Project Estimate | TAYCO LLC",
  description:
    "Request a free residential or commercial construction, roofing, remodeling, or restoration estimate from TAYCO LLC in Wisconsin & Illinois.",
};

export default function EstimateLayout({ children }: { children: ReactNode }) {
  return children;
}
