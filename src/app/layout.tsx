import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ledgerline",
  description: "Your personal trading journal",
};

/*
 * Runs before first paint so there's no flash: the saved theme (light, dark or
 * system) and whether the sidebar is collapsed, both kept in this browser only.
 */
const PREFS = `(function(){try{var d=document.documentElement,t=localStorage.getItem("ll-theme")||"dark";if(t==="system")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";d.dataset.theme=t==="light"?"light":"dark";if(localStorage.getItem("ll-sidebar")==="collapsed")d.dataset.sidebar="collapsed"}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html suppressHydrationWarning
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS }} />
      </head>
      <body suppressHydrationWarning className="min-h-full flex flex-col bg-bg text-fg">{children}</body>
    </html>
  );
}
