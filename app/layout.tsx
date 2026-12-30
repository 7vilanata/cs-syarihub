import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "CS Syarihub", template: "%s | CS Syarihub" },
  description: "Dashboard kerja internal untuk memprioritaskan conversation hingga pembayaran.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased">{children}</body>
    </html>
  );
}
