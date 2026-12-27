import type { Metadata, Viewport } from "next";
import { Alegreya_Sans, Rye } from "next/font/google";
import AccessGate from "@/components/AccessGate";
import AppNav from "@/components/AppNav";
import Bootstrap from "@/components/Bootstrap";
import SaveStatus from "@/components/SaveStatus";
import Toaster from "@/components/Toaster";
import "./globals.css";

const display = Rye({ subsets: ["latin", "latin-ext"], variable: "--font-display", weight: "400" });
const body = Alegreya_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-body",
  weight: ["400", "500", "700", "800"],
});

export const metadata: Metadata = {
  title: "Berry",
  description:
    "Ta collection de cartes One Piece : scanner, classeurs, recherches et ventes, avec un radar des bonnes affaires Vinted.",
  appleWebApp: { capable: true, title: "Berry", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0D3245", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className={`${display.variable} ${body.variable} font-body`}>
        <AppNav />
        <div className="pb-20 md:pb-0 md:pl-[96px]">{children}</div>
        <SaveStatus />
        <Toaster />
        <AccessGate />
        <Bootstrap />
      </body>
    </html>
  );
}
