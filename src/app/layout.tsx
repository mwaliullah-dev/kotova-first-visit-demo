// Root layout: the HTML shell shared by every page.
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ensikäynti – demo",
  description: "Demo: booking a new customer's first cleaning visit (fictional data).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // Finnish is the default UI language (the toggle comes in step 8).
  return (
    <html lang="fi">
      <body>{children}</body>
    </html>
  );
}
