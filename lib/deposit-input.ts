import { z } from 'zod'

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const depositInput = z.object({
  bank: z.string().trim().min(1).max(60),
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
