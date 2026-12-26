import type { Metadata, Viewport } from "next";
import { Fraunces, Inter, JetBrains_Mono } from "next/font/google";
import AccessGate from "@/components/AccessGate";
import AppNav from "@/components/AppNav";
import Toaster from "@/components/Toaster";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600"],
});
const inter = Inter({ subsets: ["latin"], variable: "--font-body" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Le Pokéradar à Pépites",
  description:
    "Ta collection de cartes Pokémon, tes classeurs, tes recherches et tes ventes, avec un radar des bonnes affaires Vinted et eBay.",
  appleWebApp: { capable: true, title: "Pokéradar", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0b0d12", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className={`${fraunces.variable} ${inter.variable} ${jetbrainsMono.variable} font-body`}>
        <AppNav />
        <div className="pb-20 md:pb-0 md:pl-[88px]">{children}</div>
        <Toaster />
        <AccessGate />
      </body>
    </html>
  );
}
