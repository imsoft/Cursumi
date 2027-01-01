import { PrismaClient } from '../generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { poolConfig } from './database-url'

const connectionString = process.env.DATABASE_URL

if (!connectionString) {
  throw new Error('DATABASE_URL no está definida en las variables de entorno')
}

const adapter = new PrismaPg(poolConfig(connectionString, process.env.DATABASE_CA_CERT))

// SECURITY: los códigos de acceso (hash y texto en claro) se omiten por defecto
// en TODAS las lecturas; solo las rutas del instructor los re-incluyen explícitamente.
const createPrismaClient = () =>
  new PrismaClient({
    adapter,
    omit: {
      course: { joinCode: true, joinCodeHash: true },
      courseSession: { joinCode: true, joinCodeHash: true },
    },
  })

const globalForPrisma = global as unknown as {
  prisma: ReturnType<typeof createPrismaClient>
}

const prisma = globalForPrisma.prisma || createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

export { prisma }
