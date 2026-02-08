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
      <head>
        <style dangerouslySetInnerHTML={{
          __html: `
            #main-nav { display: none !important; }
            body { 
              background-color: #fff !important; 
              color: #000 !important; 
              margin: 0;
              padding: 0;
            }
          `
        }} />
      </head>
      <body>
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
      </body>
    </html>
  );
}
