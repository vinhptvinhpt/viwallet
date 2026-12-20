import { z } from 'zod'

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const depositInput = z.object({
  /// A wallet of the user's that stands for the bank; its name is copied into `bank`.
  walletId: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  principal: z.number().int().positive(),
  currency: z.string().length(3).default('VND'),
  rate: z.number().positive().max(100),
  termMonths: z.number().int().min(1).max(120),
  startDate: day,
  maturityDate: day,
  interest: z.number().int().nonnegative().nullable().optional(),
  note: z.string().max(200).nullable().optional(),
})

/** The wallet fields a deposit is shown with. */
export const WALLET_SELECT = { id: true, name: true, color: true } as const
