-- Учёт по странам: у записи и у начального остатка счёта — страна и валюта,
-- у пользователя — страна, в которой он сейчас. Всё, что было, — Украина и гривна.
ALTER TABLE "User" ADD COLUMN "country" TEXT NOT NULL DEFAULT 'UA';

ALTER TABLE "Account" ADD COLUMN "country" TEXT NOT NULL DEFAULT 'UA',
ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'UAH';

ALTER TABLE "Transaction" ADD COLUMN "country" TEXT NOT NULL DEFAULT 'UA',
ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'UAH';

CREATE INDEX "Transaction_userId_country_currency_occurredAt_idx" ON "Transaction"("userId", "country", "currency", "occurredAt");
