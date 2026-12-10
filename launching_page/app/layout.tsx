import "./globals.css";
import AnalyticsTracker from "./_components/AnalyticsTracker";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

export const metadata = {
  title: "Wallpaper Sync — Native 4K Wallpaper Manager for Windows",
  description: "Built with Tauri v2 and Rust. Personalized starter packs, selective 4K cloud browsing, and non-destructive multi-monitor orientation controls.",
  icons: {
    icon: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <body>
        <AnalyticsTracker />
        {children}
      </body>
    </html>
  );
}
