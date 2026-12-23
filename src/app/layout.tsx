import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const body = Inter({ subsets: ["latin"], variable: "--font-body" });
const title = Space_Grotesk({ subsets: ["latin"], variable: "--font-title" });

export const metadata: Metadata = {
  title: { default: "Party Gamer", template: "%s · Party Gamer" },
  description: "Decida com seus amigos o que jogar hoje.",
  appleWebApp: { capable: true, title: "Party Gamer", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0f1013" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${body.variable} ${title.variable}`}>
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
