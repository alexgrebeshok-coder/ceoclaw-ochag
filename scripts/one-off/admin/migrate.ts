/**
 * One-off admin task (former GET /api/admin/migrate)
 * Run: npm run admin:migrate
 */

import { prisma } from '@/lib/db';

async function main() {
  try {
    // Only create User table - needed for registration
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS "User" (
        "id" TEXT NOT NULL,
        "name" TEXT,
        "email" TEXT UNIQUE,
        "emailVerified" TIMESTAMP(3),
        "image" TEXT,
        "password" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL,
        CONSTRAINT "User_pkey" PRIMARY KEY ("id")
      );
    `;
    
    console.log(JSON.stringify({ 
      success: true, 
      message: 'User table ready'
    }, null, 2));
  } catch (error) {
    console.error('Migration error:', error);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
