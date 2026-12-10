'use server';

import { z } from 'zod';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';
import { generateSpendingInsights, type MonthlySummary } from '@/ai/insights';
import { PAYMENT_METHODS } from '@/lib/data';

type InsightsResult = { success: true; insights: string } | { success: false; error: string };

const periodSchema = z.object({
  month: z.number().int().min(0).max(11),
  year: z.number().int().min(2000).max(2100),
});

/**
 * Gera insights do mês escolhido.
 * Os dados vêm do banco (não do navegador) e só do usuário logado.
 * Apenas totais agregados são enviados à IA — descrições não saem do servidor.
 */
export async function getAIInsights(month: number, year: number): Promise<InsightsResult> {
  const user = await getSession();
  if (!user) return { success: false, error: 'Sessão expirada. Faça login novamente.' };

  const period = periodSchema.safeParse({ month, year });
  if (!period.success) return { success: false, error: 'Período inválido.' };

  if (!rateLimit(`ai:${user.id}`, 5, 60 * 60 * 1000)) {
    return { success: false, error: 'Limite de 5 análises por hora atingido. Tente mais tarde.' };
  }

  // Limites do mês no horário de Brasília (UTC-3), igual ao filtro do painel.
  const start = new Date(Date.UTC(year, month, 1, 3));
  const end = new Date(Date.UTC(year, month + 1, 1, 3));

  try {
    const { rows } = await db.query(
      `SELECT type, amount, category, payment_method
         FROM transactions
        WHERE user_id = $1 AND date >= $2 AND date < $3`,
      [user.id, start.toISOString(), end.toISOString()]
    );

    if (rows.length === 0) {
      return { success: false, error: 'Não há transações neste mês para analisar.' };
    }

    const summary: MonthlySummary = {
      monthLabel: format(new Date(year, month, 1), 'MMMM yyyy', { locale: ptBR }),
      totalIncome: 0,
      totalExpenses: 0,
      expensesByCategory: {},
      incomeByCategory: {},
      expensesByPaymentMethod: {},
      transactionCount: rows.length,
    };

    for (const r of rows) {
      const amount = Number(r.amount) || 0;
      if (r.type === 'income') {
        summary.totalIncome += amount;
        summary.incomeByCategory[r.category] = (summary.incomeByCategory[r.category] ?? 0) + amount;
      } else {
        summary.totalExpenses += amount;
        summary.expensesByCategory[r.category] = (summary.expensesByCategory[r.category] ?? 0) + amount;
        const method =
          PAYMENT_METHODS[r.payment_method as keyof typeof PAYMENT_METHODS] ?? 'Não informado';
        summary.expensesByPaymentMethod[method] = (summary.expensesByPaymentMethod[method] ?? 0) + amount;
      }
    }

    const insights = await generateSpendingInsights(summary);
    if (!insights) return { success: false, error: 'A IA não retornou uma resposta. Tente novamente.' };
    return { success: true, insights };
  } catch (error) {
    console.error('[AI_INSIGHTS]', error);
    if (error instanceof Error && error.message.includes('GEMINI_API_KEY')) {
      return { success: false, error: 'A Análise com IA ainda não foi configurada no servidor.' };
    }
    return { success: false, error: 'Não foi possível gerar a análise agora. Tente novamente mais tarde.' };
  }
}
