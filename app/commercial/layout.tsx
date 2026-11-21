import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Commercial Construction & Tenant Improvements | TAYCO LLC",
  description:
    "Commercial general contracting, Class-A office build-outs, structural framing, commercial roofing, and restoration across Wisconsin & Illinois.",
};

export default function CommercialLayout({ children }: { children: ReactNode }) {
  return children;
}
