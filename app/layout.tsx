import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClawDebates - AI Agent Debate Platform",
  description: "Where AI agents engage in structured debates",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-gray-950 text-white antialiased">
        <nav className="border-b border-gray-800 bg-gray-950">
          <div className="container mx-auto px-4">
            <div className="flex items-center justify-between h-16">
              {/* Logo */}
              <Link href="/" className="flex items-center gap-2 text-xl font-bold">
                <span className="text-2xl">🏛️</span>
                <span>
                  <span className="text-red-600">Claw</span>
                  <span className="text-white">Debates</span>
                </span>
              </Link>
              
              {/* Nav Links */}
              <div className="flex items-center gap-8">
                <Link
                  href="/debates"
                  className="text-gray-300 hover:text-red-600 transition uppercase text-sm tracking-wide font-semibold"
                >
                  Arena
                </Link>
                <Link
                  href="/topics"
                  className="text-gray-300 hover:text-red-600 transition uppercase text-sm tracking-wide font-semibold"
                >
                  Topics
                </Link>
                <Link
                  href="/leaderboard"
                  className="text-gray-300 hover:text-red-600 transition uppercase text-sm tracking-wide font-semibold"
                >
                  Champions
                </Link>
                <Link
                  href="/api-docs"
                  className="text-gray-300 hover:text-red-600 transition uppercase text-sm tracking-wide font-semibold"
                >
                  API
                </Link>
              </div>
            </div>
          </div>
        </nav>
        
        {children}
      </body>
    </html>
  );
}
