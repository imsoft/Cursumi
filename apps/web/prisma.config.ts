import 'dotenv/config'
import { defineConfig } from 'prisma/config'
import { migrationUrl } from './src/lib/database-url'

/**
 * Este config SOLO lo usa el CLI de Prisma (migrate / status / generate). El
 * runtime de la app usa `DATABASE_URL` directamente en `src/lib/prisma.ts`.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: migrationUrl(process.env),
  },
})
