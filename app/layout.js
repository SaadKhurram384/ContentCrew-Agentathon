import { Inter, Space_Grotesk, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import IntroSlides from "@/components/IntroSlides";

const body = Inter({ variable: "--font-body", subsets: ["latin"] });
const heading = Space_Grotesk({ variable: "--font-heading", subsets: ["latin"], weight: ["500", "600"] });
const code = IBM_Plex_Mono({ variable: "--font-code", subsets: ["latin"], weight: ["400", "500"] });

export const metadata = {
  title: "Content Crew",
  description: "A crew of AI agents that plans, researches, writes, checks and designs a week of LinkedIn and Instagram posts. You approve every one.",
};

// The landing page (/) and the app (/app) each bring their own frame, so this layout only sets up the page and the fonts.
export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${body.variable} ${heading.variable} ${code.variable} h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <IntroSlides />
      </body>
    </html>
  );
}
