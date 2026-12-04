import type { Metadata, Viewport } from "next";
import { Poppins, Roboto } from "next/font/google";
import { Suspense } from "react";
import { InstallBanner } from "@/components/InstallBanner";
import { RegisterServiceWorker } from "@/components/RegisterServiceWorker";
import { RouteFocus } from "@/components/RouteFocus";
import "katex/dist/katex.min.css";
import "./globals.css";

const poppins = Poppins({
  variable: "--font-poppins",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
});

const roboto = Roboto({
  variable: "--font-roboto",
  weight: ["400"],
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Study Twin",
  description: "Learn forward, fix backward. A study companion for JEE and NEET.",
  applicationName: "Study Twin",
  appleWebApp: { capable: true, title: "Study Twin", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#158A73",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${poppins.variable} ${roboto.variable} antialiased`}>
      <body>
        {children}
        <InstallBanner />
        <RegisterServiceWorker />
        {/* usePathname suspends on routes whose params are only known at request time (cacheComponents). */}
        <Suspense fallback={null}>
          <RouteFocus />
        </Suspense>
      </body>
    </html>
  );
}
