-- Origen de cada venta: si el alumno llegó por el enlace del instructor, por la
-- recomendación de otra persona o por Cursumi, y qué porcentaje se aplicó.
-- Solo agrega columnas opcionales: las ventas anteriores quedan en NULL
-- ("Sin registro") y ningún dato existente se modifica.
CREATE TYPE "SaleOrigin" AS ENUM ('instructor_link', 'recommendation', 'cursumi');

ALTER TABLE "Transaction"
  ADD COLUMN "origin"       "SaleOrigin",
  ADD COLUMN "originUserId" TEXT,
  ADD COLUMN "feePercent"   INTEGER;

CREATE INDEX "Transaction_originUserId_idx" ON "Transaction"("originUserId");

ALTER TABLE "Transaction"
  ADD CONSTRAINT "Transaction_originUserId_fkey" FOREIGN KEY ("originUserId")
  REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
