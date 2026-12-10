import { z } from 'zod';
import { NextResponse } from 'next/server';

// Mensagens de erro em português para os casos genéricos do Zod.
z.setErrorMap((issue, ctx) => {
  const field = issue.path.join('.') || 'campo';
  if (issue.code === z.ZodIssueCode.invalid_type) {
    return { message: issue.received === 'undefined' ? `Campo obrigatório: ${field}` : `Tipo inválido: ${field}` };
  }
  if (issue.code === z.ZodIssueCode.invalid_enum_value) return { message: `Valor inválido: ${field}` };
  if (issue.code === z.ZodIssueCode.invalid_string) return { message: `Formato inválido: ${field}` };
  return { message: ctx.defaultError };
});

const isoDate = z
  .string()
  .max(40)
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Data inválida');

const money = z.coerce
  .number()
  .finite()
  .positive('O valor deve ser positivo')
  .max(1_000_000_000, 'Valor muito alto');

const emptyToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);

export const emailSchema = z.string().trim().toLowerCase().email('E-mail inválido').max(254);

// bcrypt só considera os primeiros 72 bytes.
export const newPasswordSchema = z
  .string()
  .min(8, 'A senha deve ter pelo menos 8 caracteres')
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'A senha deve ter no máximo 72 caracteres');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Nome muito curto').max(100),
  email: emailSchema,
  password: newPasswordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: newPasswordSchema,
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(200),
});

export const transactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: money,
  description: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(60),
  date: isoDate,
  paymentMethod: z.preprocess(
    emptyToUndefined,
    z.enum(['credit', 'debit', 'pix', 'cash', 'other']).optional()
  ),
  isRecurring: z.boolean().optional().default(false),
});

export const investmentSchema = z.object({
  type: z.string().trim().min(1).max(60),
  amount: money,
  yieldRate: z.coerce.number().finite().min(-100).max(1000),
  yieldPeriod: z.enum(['annual', 'monthly']),
  startDate: isoDate,
  maturityDate: z.preprocess(emptyToUndefined, isoDate.optional()),
});

export const idSchema = z.string().uuid();

/** Lê o corpo JSON e valida. Retorna os dados ou uma resposta 400 pronta. */
export async function parseBody<T extends z.ZodTypeAny>(
  req: Request,
  schema: T
): Promise<{ data: z.infer<T> } | { error: NextResponse }> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return { error: new NextResponse('JSON inválido', { status: 400 }) };
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? 'Dados inválidos';
    return { error: new NextResponse(message, { status: 400 }) };
  }
  return { data: result.data };
}
