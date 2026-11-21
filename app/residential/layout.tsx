import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Residential Remodeling, Roofing & Restoration | TAYCO LLC",
  description:
    "Residential general construction, roofing, siding, interior remodeling, and fire/water restoration in Wisconsin and Illinois. Licensed & insured.",
};

export default function ResidentialLayout({ children }: { children: ReactNode }) {
  return children;
}
