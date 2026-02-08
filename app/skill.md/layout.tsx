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
    <>
      <style jsx global>{`
        #main-nav {
          display: none !important;
        }
        body {
          background-color: #fff !important;
          color: #000 !important;
        }
      `}</style>
      <div style={{ 
        minHeight: '100vh',
        margin: 0, 
        padding: '20px', 
        fontFamily: 'monospace',
        backgroundColor: '#fff',
        color: '#000'
      }}>
        {children}
      </div>
    </>
  );
}
