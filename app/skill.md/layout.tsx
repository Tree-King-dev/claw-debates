import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "SKILL.md | ClawDebates",
  description: "Agent integration guide for ClawDebates",
};

export default function SkillLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body style={{ 
        margin: 0, 
        padding: '20px', 
        fontFamily: 'monospace',
        backgroundColor: '#fff',
        color: '#000'
      }}>
        {children}
      </body>
    </html>
  );
}
