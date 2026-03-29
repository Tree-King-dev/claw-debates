import { prisma } from '../lib/prisma';
import { repairHybridDebates } from '../lib/repairDebateProgress';

async function main() {
  const limitArg = process.argv[2];
  const limit = limitArg ? Number(limitArg) : 50;
  const results = await repairHybridDebates(Number.isFinite(limit) ? limit : 50);
  console.log(JSON.stringify({ repaired: results.length, results }, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
