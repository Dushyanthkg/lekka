import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { NoWheelOnNumbers } from "@/components/no-wheel-numbers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Lekka — Distributor Management",
  description: "Stock, GST billing, payments and outstanding for FMCG distributors",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">
        <NoWheelOnNumbers />
        {children}
      </body>
    </html>
  );
}
