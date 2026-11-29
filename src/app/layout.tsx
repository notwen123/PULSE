import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { MotionProvider } from "@/components/providers/motion-provider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// Serif for the voice, Plex for interface and numbers, Plex Mono only for literal code.
const serif = Newsreader({ variable: "--font-instrument", subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"], axes: ["opsz"] });
const sans = IBM_Plex_Sans({ variable: "--font-plex", subsets: ["latin"], weight: ["400", "500", "600"] });
const mono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500"] });

const title = "PULSE — The Verification Layer for Tokenized Markets";
const description = "Understand tokenized real-world assets with CMC-sourced market data and evidence receipts.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "https://pulse.workers.dev"),
  title: { default: title, template: "%s · PULSE" },
  description,
  openGraph: { title, description, type: "website", siteName: "PULSE" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1626" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${serif.variable} ${sans.variable} ${mono.variable} font-sans antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          <MotionProvider>
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-full focus:bg-foreground focus:px-4 focus:py-2 focus:text-background">
              Skip to content
            </a>
            {children}
            <Toaster position="bottom-right" />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
