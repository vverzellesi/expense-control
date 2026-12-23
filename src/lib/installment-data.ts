import prisma from "@/lib/db";
import type { AuthContext } from "@/lib/auth-utils";
import { endOfBusinessToday } from "@/lib/date-utils";
import { groupStandaloneParcels, summarizePurchase, type PurchaseSummary } from "@/lib/installment-schedule";

const PARCEL_SELECT = { date: true, amount: true, currentInstallment: true } as const;

/** Compras parceladas, agrupadas ou avulsas. Avulsas já quitadas ficam de fora. */
export async function loadInstallmentPurchases(ctx: Pick<AuthContext, "ownerFilter">): Promise<PurchaseSummary[]> {
  const endOfToday = endOfBusinessToday();
  const [groups, standalone] = await Promise.all([
    prisma.installment.findMany({
      where: { ...ctx.ownerFilter },
      select: {
        id: true,
        description: true,
        totalInstallments: true,
        installmentAmount: true,
        transactions: { where: { deletedAt: null, type: "EXPENSE" }, select: PARCEL_SELECT },
      },
    }),
    prisma.transaction.findMany({
      where: {
        ...ctx.ownerFilter,
        deletedAt: null,
        type: "EXPENSE",
        isInstallment: true,
        installmentId: null,
        investmentTransaction: null,
        currentInstallment: { not: null },
        totalInstallments: { not: null },
      },
      select: { id: true, description: true, origin: true, totalInstallments: true, ...PARCEL_SELECT },
    }),
  ]);

  const grouped = groups.map(({ transactions, ...group }) => summarizePurchase({ ...group, parcels: transactions }, endOfToday));
  const loose = groupStandaloneParcels(standalone)
    .map((purchase) => summarizePurchase(purchase, endOfToday))
    .filter((purchase) => purchase?.isActive);
  return [...grouped, ...loose].filter((purchase): purchase is PurchaseSummary => !!purchase);
}
