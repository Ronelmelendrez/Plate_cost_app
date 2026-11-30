import { Decimal } from 'decimal.js';

import { calculateChannelPricing } from '@core/costing/channelPricing';
import { calculateRecipeCost, type RecipeCostInput } from '@core/costing/costEngine';
import { isUnitMismatchError, type RecipeUnitSizes } from '@core/costing/units';

interface BreakEvenDishContributionInput {
  recipe: RecipeCostInput;
  channelId: string;
  channel: {
    commissionPct: string;
    paymentFeePct: string;
  };
  priceMinor: number;
  fractionDigits: number;
  wastePct: string;
  unitSizes: RecipeUnitSizes;
  settings: {
    pricesIncludeTax: boolean;
    taxPct: string;
    feesOnTaxIncludedPrice: boolean;
  };
}

export type BreakEvenDishContribution =
  | { kind: 'valid'; contribution: Decimal }
  | { kind: 'invalidUnits' };

export function calculateBreakEvenDishContribution(
  input: BreakEvenDishContributionInput,
): BreakEvenDishContribution {
  let recipeCost: ReturnType<typeof calculateRecipeCost>;
  try {
    recipeCost = calculateRecipeCost(
      input.recipe,
      input.wastePct,
      input.fractionDigits,
      input.unitSizes,
    );
  } catch (error) {
    if (isUnitMismatchError(error)) {
      return { kind: 'invalidUnits' };
    }
    throw error;
  }

  const costPerPortion = recipeCost.foodCostPerPortion.plus(
    recipeCost.packagingCostByChannel[input.channelId] ?? new Decimal(0),
  );
  const pricing = calculateChannelPricing({
    costPerPortion,
    priceMinor: input.priceMinor,
    fractionDigits: input.fractionDigits,
    commissionPct: input.channel.commissionPct,
    paymentFeePct: input.channel.paymentFeePct,
    pricesIncludeTax: input.settings.pricesIncludeTax,
    taxPct: input.settings.taxPct,
    feesOnTaxIncludedPrice: input.settings.feesOnTaxIncludedPrice,
  });
  return { kind: 'valid', contribution: pricing.profit };
}
