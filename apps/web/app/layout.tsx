import type { Metadata, Viewport } from "next";
import { Poppins, Roboto } from "next/font/google";
import { RegisterServiceWorker } from "@/components/RegisterServiceWorker";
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
  icons: { apple: "/icons/apple-touch-icon.png" },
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
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
