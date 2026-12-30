-- Apple Pay: оплаты телефоном приходят от команды iPhone на /api/transactions.
-- Только добавляем: источник записи, ID операции с телефона (повтор не создаёт
-- вторую запись) и хеш токена, по которому команда входит.
ALTER TYPE "TxSource" ADD VALUE 'APPLE_PAY';

ALTER TABLE "User" ADD COLUMN "apiTokenHash" TEXT,
ADD COLUMN "apiTokenAt" TIMESTAMP(3);

ALTER TABLE "Transaction" ADD COLUMN "externalId" TEXT;

CREATE UNIQUE INDEX "User_apiTokenHash_key" ON "User"("apiTokenHash");

CREATE UNIQUE INDEX "Transaction_userId_externalId_key" ON "Transaction"("userId", "externalId");
