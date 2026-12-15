import type { Metadata, Viewport } from "next";
import { Nunito, Nunito_Sans } from "next/font/google";
import "./globals.css";

const heading = Nunito({ variable: "--font-heading", subsets: ["latin"], weight: ["700", "800", "900"] });
const body = Nunito_Sans({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Platypus Academy", template: "%s · Platypus Academy" },
  description: "Private training for the Platypus Window Wash team.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#093d32",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-CA" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="min-h-full bg-ivory text-ink">{children}</body>
    </html>
  );
}
