// Root layout: the HTML shell shared by every page.
import type { Metadata } from "next";
import { fi } from "@/i18n/fi";
import "./globals.css";

export const metadata: Metadata = {
  title: fi.app.pageTitle,
  description: fi.app.pageDescription,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fi">
      <body>{children}</body>
    </html>
  );
}
