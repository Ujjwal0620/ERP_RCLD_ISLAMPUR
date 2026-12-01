import type { Metadata } from "next";
import "./globals.css";
import "./styles/design-system.css";

export const metadata: Metadata = {
  title: "RCLD Islampur ERP",
  description: "Institute operations and student management system",
  robots: { index: false, follow: false },
  icons: { icon: "/assets/logo.png", apple: "/assets/logo.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
