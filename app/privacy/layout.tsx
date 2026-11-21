import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Privacy Policy & Data Protection | TAYCO LLC",
  description:
    "Privacy policy, cookie governance, and project photography confidentiality standards for TAYCO LLC.",
};

export default function PrivacyLayout({ children }: { children: ReactNode }) {
  return children;
}
