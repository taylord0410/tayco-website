import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Trade Partner & Subcontractor Application | TAYCO LLC",
  description:
    "Apply to join TAYCO LLC's pre-qualified subcontractor and trade partner network across Wisconsin and Illinois.",
};

export default function VendorApplicationLayout({ children }: { children: ReactNode }) {
  return children;
}
