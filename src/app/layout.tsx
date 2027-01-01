import type { Metadata, Viewport } from "next";
import { Inter, Montserrat } from "next/font/google";
import "./globals.css";
import { NavigationProgress } from "@/components/navigation-progress";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// The firm's brand font: firm name, headings and buttons. Tables and forms stay in
// Inter, which is narrower, so more fits on a line.
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap" });

export const metadata: Metadata = {
  title: "Task Management · Sagar B Shah & Associates",
  description: "Compliance task tracker",
  robots: { index: false, follow: false },
  applicationName: "SBS Tasks",
  appleWebApp: { capable: true, title: "SBS Tasks", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-icon-180.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0a4d5f",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${montserrat.variable}`}>
      <body className="min-h-screen antialiased">
        <NavigationProgress />
        {children}
      </body>
    </html>
  );
}
