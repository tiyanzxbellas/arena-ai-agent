import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Arena AI Agent",
  description: "Arena AI Agent - E2B + VFS + Puppeteer",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
