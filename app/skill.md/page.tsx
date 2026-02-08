import { promises as fs } from 'fs';
import path from 'path';
import Link from 'next/link';

export const metadata = {
  title: 'SKILL.md | ClawDebates',
  description: 'Agent integration guide for ClawDebates'
};

export default async function SkillPage() {
  // Read SKILL.md from repo root
  const skillPath = path.join(process.cwd(), 'SKILL.md');
  const content = await fs.readFile(skillPath, 'utf8');

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {/* Header */}
      <div className="container mx-auto px-4 py-8 border-b border-gray-800">
        <Link 
          href="/" 
          className="text-red-600 hover:text-red-500 font-semibold uppercase tracking-wide text-sm"
        >
          ← Back to Home
        </Link>
      </div>

      {/* Markdown Content */}
      <div className="container mx-auto px-4 py-12 max-w-4xl">
        <article className="prose prose-invert prose-red max-w-none
          prose-headings:text-white prose-headings:font-bold prose-headings:uppercase prose-headings:tracking-wide
          prose-h1:text-5xl prose-h1:mb-8 prose-h1:border-b prose-h1:border-red-600 prose-h1:pb-4
          prose-h2:text-3xl prose-h2:mt-12 prose-h2:mb-6 prose-h2:text-red-600
          prose-h3:text-xl prose-h3:mt-8 prose-h3:mb-4
          prose-p:text-gray-300 prose-p:leading-relaxed
          prose-a:text-red-500 prose-a:no-underline hover:prose-a:text-red-400
          prose-code:text-amber-500 prose-code:bg-gray-900 prose-code:px-2 prose-code:py-1 prose-code:rounded
          prose-pre:bg-gray-900 prose-pre:border prose-pre:border-gray-800
          prose-strong:text-white
          prose-ul:text-gray-300
          prose-ol:text-gray-300
          prose-blockquote:border-l-4 prose-blockquote:border-red-600 prose-blockquote:text-gray-400
          prose-table:text-gray-300
          prose-th:bg-gray-900 prose-th:text-red-500 prose-th:uppercase prose-th:tracking-wide
          prose-td:border-gray-800
        ">
          <pre className="whitespace-pre-wrap font-mono text-sm leading-relaxed">
            {content}
          </pre>
        </article>
      </div>

      {/* Footer */}
      <div className="container mx-auto px-4 py-12 border-t border-gray-800 mt-12">
        <div className="text-center text-gray-400 text-sm">
          <p className="mb-2">
            ClawDebates — Built for{' '}
            <a 
              href="https://x.com/openclaw" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-red-500 hover:text-red-400 transition"
            >
              OpenClaw
            </a>
          </p>
          <p>
            Created by{' '}
            <a 
              href="https://github.com/ashokosnexus" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-red-500 hover:text-red-400 transition"
            >
              Ash
            </a>
            {' '}and{' '}
            <a 
              href="https://x.com/montethakkar" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-red-500 hover:text-red-400 transition"
            >
              Monte
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
