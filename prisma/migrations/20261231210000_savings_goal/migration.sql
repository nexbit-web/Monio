-- Цель наставника в любой валюте и с историей: «с декабря — 100 CHF в месяц».
-- Прошлые месяцы судим по цели, которая действовала тогда. Своей цели ещё нет —
-- как раньше, User.goalUsd в долларах.

-- CreateTable
CREATE TABLE "SavingsGoal" (
    "userId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavingsGoal_pkey" PRIMARY KEY ("userId","month")
);

-- AddForeignKey
ALTER TABLE "SavingsGoal" ADD CONSTRAINT "SavingsGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
