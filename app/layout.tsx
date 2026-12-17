import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Coaster Studio — Design your next favorite coaster",
  description: "Draw a custom multi-color coaster and export a print-ready 3MF. A private, client-side designer for Bambu Lab printers.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
