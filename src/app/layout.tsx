import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { NavigationProgress } from "@/components/navigation-progress";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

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
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen antialiased">
        <NavigationProgress />
        {children}
      </body>
    </html>
  );
}
