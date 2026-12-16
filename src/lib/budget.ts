// Soma do orçamento do pacote: usa o custo final quando existe, senão o estimado.
import type { PackageItem } from '@/types';
import { BUDGET_CATEGORY_IDS } from '@/lib/categories'; // Etapa 2c2

export interface BudgetSummary {
  estimatedTotal: number;
  paidTotal: number;
  /** Custo considerado: final_cost quando preenchido, senão estimated_cost. */
  projectedTotal: number;
  remaining: number;
  overBudget: boolean;
  usedPct: number;
  byCategory: Record<number, number>;
  /** Etapa 3a (checkbox): itens com o checkbox desmarcado (não somam no total). */
  excludedTotal: number;
  excludedCount: number;
}

/** Etapa 3a (checkbox): o item soma no orçamento? Sim, a menos que a pessoa tenha desmarcado.
 *  (Ao preencher um valor, o checkbox volta a ser marcado: ver PackageItemRow.) */
export function inBudget(item: Pick<PackageItem, 'in_budget'>): boolean {
  // R2c: só a coluna in_budget vale (o meta_details não guarda mais o checkbox)
  return item.in_budget !== false;
}

/** R2c: grava o checkbox só na coluna in_budget. */
export function budgetPatch(v: boolean): Pick<PackageItem, 'in_budget'> {
  return { in_budget: v };
}

export function itemCost(item: Pick<PackageItem, 'final_cost' | 'estimated_cost'>): number {
  if (item.final_cost !== null && item.final_cost !== undefined) return Number(item.final_cost);
  return Number(item.estimated_cost ?? 0);
}

export function summarizeBudget(items: PackageItem[], budgetLimit: number): BudgetSummary {
  let estimatedTotal = 0;
  let paidTotal = 0;
  let projectedTotal = 0;
  const byCategory: Record<number, number> = {};
  let excludedTotal = 0;
  let excludedCount = 0;
  for (const it of items) {
    if (!BUDGET_CATEGORY_IDS.includes(it.category_id)) continue; // Etapa 2c2: Checklist não soma
    if (!inBudget(it)) {
      // Etapa 3a (checkbox): desmarcado pela pessoa
      excludedTotal += itemCost(it);
      excludedCount += 1;
      continue;
    }
    estimatedTotal += Number(it.estimated_cost ?? 0);
    const cost = itemCost(it);
    projectedTotal += cost;
    if (it.status === 'pago') paidTotal += cost;
    byCategory[it.category_id] = (byCategory[it.category_id] ?? 0) + cost;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  const limit = Number(budgetLimit) || 0;
  return {
    estimatedTotal: r(estimatedTotal),
    paidTotal: r(paidTotal),
    projectedTotal: r(projectedTotal),
    remaining: r(limit - projectedTotal),
    overBudget: limit > 0 && projectedTotal > limit,
    usedPct: limit > 0 ? Math.round((projectedTotal / limit) * 100) : 0,
    byCategory,
    excludedTotal: r(excludedTotal),
    excludedCount,
  };
}
