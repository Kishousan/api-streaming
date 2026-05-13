import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  // Create admin user
  const adminPassword = await bcrypt.hash('admin123', 12);
  await prisma.user.upsert({
    where: { email: 'admin@streaming.com' },
    update: {},
    create: {
      email: 'admin@streaming.com',
      passwordHash: adminPassword,
      name: 'Admin',
      role: 'ADMIN',
    },
  });

  // Create a test user
  const userPassword = await bcrypt.hash('user1234', 12);
  await prisma.user.upsert({
    where: { email: 'user@test.com' },
    update: {},
    create: {
      email: 'user@test.com',
      passwordHash: userPassword,
      name: 'Test User',
      role: 'USER',
    },
  });

  // Create default categories
  const categories = ['Action', 'Comedy', 'Drama', 'Horror', 'Sci-Fi', 'Documentary', 'Thriller', 'Animation'];
  for (const name of categories) {
    await prisma.category.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  console.log('Seed completed successfully');
  console.log('Admin: admin@streaming.com / admin123');
  console.log('User:  user@test.com / user1234');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
