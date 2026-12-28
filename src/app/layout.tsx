import type { Metadata, Viewport } from "next";
import { Baskervville, Lato } from "next/font/google";
import "./globals.css";

// Las dos familias del manual de marca, autoalojadas por next/font.
const baskervville = Baskervville({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-baskervville",
});

const lato = Lato({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-lato",
});

export const metadata: Metadata = {
  title: { default: "ImparComm", template: "%s · ImparComm" },
  description: "CRM relacional por empleado de Impar Capital",
  appleWebApp: { capable: true, title: "ImparComm", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F6F5F4",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${baskervville.variable} ${lato.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col overflow-x-hidden min-w-0">{children}</body>
    </html>
  );
}
