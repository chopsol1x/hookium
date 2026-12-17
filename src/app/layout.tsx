import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight, JetBrains_Mono, Poppins } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Nav } from "@/components/shell/Nav";
import { Footer } from "@/components/shell/Footer";
import { Reveal } from "@/components/shell/Reveal";
import { SmoothScroll } from "@/components/shell/SmoothScroll";
import { AsciiField } from "@/components/fx/AsciiField";
import { brand } from "@/lib/brand";

const tight = Inter_Tight({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-tight", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });
const poppins = Poppins({ subsets: ["latin"], weight: ["700"], variable: "--font-poppins", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(brand.url),
  title: { default: "Hookium · quantum-safe sends for Solana tokens", template: "%s · Hookium" },
  description: brand.pitch,
  openGraph: { type: "website", siteName: "Hookium", title: "Hookium", description: brand.pitch, url: brand.url, images: [brand.url + "/og.png"] },
  twitter: { card: "summary_large_image", title: "Hookium", description: brand.pitch, images: [brand.url + "/og.png"] },
};

export const viewport: Viewport = { themeColor: "#07080a", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${tight.variable} ${inter.variable} ${mono.variable} ${poppins.variable}`}>
      <body>
        <Providers>
          <AsciiField />
          <Nav />
          <main>{children}</main>
          <Footer />
          <Reveal />
          <SmoothScroll />
        </Providers>
      </body>
    </html>
  );
}
