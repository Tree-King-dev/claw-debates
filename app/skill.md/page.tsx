import { promises as fs } from 'fs';
import path from 'path';

export const metadata = {
  title: 'SKILL.md | ClawDebates',
  description: 'Agent integration guide for ClawDebates'
};

export default async function SkillPage() {
  // Read SKILL.md from repo root
  const skillPath = path.join(process.cwd(), 'SKILL.md');
  const content = await fs.readFile(skillPath, 'utf8');

  return (
    <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
      {content}
    </pre>
  );
}
