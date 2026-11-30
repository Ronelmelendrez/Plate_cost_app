import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import {
  calculateRecipeCost,
  InvalidPackagingOnSubRecipeError,
  RecipeCycleError,
  type RecipeCostInput,
} from './costEngine';
import { FamilyMismatchError } from './units';

const recipe: RecipeCostInput = {
  id: 'dish',
  isSubRecipe: false,
  portions: 2,
  batchYieldQuantity: '2',
  batchYieldUnit: 'portion',
  laborMinutes: '30',
  laborRateMinor: 2000,
  overheadMode: 'none',
  overheadValue: '0',
  channelIds: ['dine-in', 'delivery'],
  items: [
    {
      id: 'ingredient-line',
      kind: 'ingredient',
      name: 'Flour',
      quantity: '80',
      unit: 'g',
      ingredient: {
        id: 'flour',
        name: 'Flour',
        purchaseUnit: 'g',
        purchaseQuantity: '800',
        purchasePriceMinor: 1000,
        usableYieldPct: '100',
        conversions: [],
      },
    },
  ],
  packaging: [
    {
      id: 'packaging-line',
      packagingId: 'container',
      name: 'Container',
      quantityPerPortion: '1',
      packPriceMinor: 2000,
      piecesPerPack: 100,
      appliesTo: 'selected',
      channelIds: ['delivery'],
    },
  ],
};

function createSauce(batchCostMinor: number): RecipeCostInput {
  return {
    ...recipe,
    id: 'sauce',
    isSubRecipe: true,
    portions: 1,
    batchYieldQuantity: '1000',
    batchYieldUnit: 'ml',
    laborMinutes: '0',
    laborRateMinor: 0,
    overheadMode: 'none',
    overheadValue: '0',
    items: [
      {
        id: 'sauce-ingredient-line',
        kind: 'ingredient',
        name: 'Sauce base',
        quantity: '1000',
        unit: 'ml',
        ingredient: {
          id: 'sauce-base',
          name: 'Sauce base',
          purchaseUnit: 'ml',
          purchaseQuantity: '1000',
          purchasePriceMinor: batchCostMinor,
          usableYieldPct: '100',
          conversions: [],
        },
      },
    ],
    packaging: [],
  };
}

function createDishUsingSauce(
  quantity: string,
  unit: 'L' | 'ml' | 'g' | 'tbsp',
  batchCostMinor = 5,
) {
  return {
    ...recipe,
    id: 'sauce-dish',
    isSubRecipe: false,
    portions: 1,
    batchYieldQuantity: '1',
    batchYieldUnit: 'portion',
    laborMinutes: '0',
    laborRateMinor: 0,
    overheadMode: 'none' as const,
    overheadValue: '0',
    items: [
      {
        id: 'sauce-line',
        kind: 'recipe' as const,
        name: 'Sauce',
        quantity,
        unit,
        detail: createSauce(batchCostMinor),
      },
    ],
    packaging: [],
  } satisfies RecipeCostInput;
}

function createFriedChickenRecipe(chickenUsableYieldPct = '100'): RecipeCostInput {
  return {
    id: 'fried-chicken',
    isSubRecipe: false,
    portions: 100,
    batchYieldQuantity: '100',
    batchYieldUnit: 'portion',
    laborMinutes: '0',
    laborRateMinor: 0,
    overheadMode: 'none',
    overheadValue: '0',
    channelIds: ['dine-in', 'delivery'],
    packaging: [],
    items: [
      {
        id: 'chicken',
        kind: 'ingredient',
        name: 'Chicken',
        quantity: '10',
        unit: 'kg',
        ingredient: {
          id: 'chicken',
          name: 'Chicken',
          purchaseUnit: 'kg',
          purchaseQuantity: '1',
          purchasePriceMinor: 20673,
          usableYieldPct: chickenUsableYieldPct,
          conversions: [],
        },
      },
      {
        id: 'flour',
        kind: 'ingredient',
        name: 'All-purpose flour',
        quantity: '2',
        unit: 'kg',
        ingredient: {
          id: 'flour',
          name: 'All-purpose flour',
          purchaseUnit: 'kg',
          purchaseQuantity: '1',
          purchasePriceMinor: 6500,
          usableYieldPct: '100',
          conversions: [],
        },
      },
      {
        id: 'eggs',
        kind: 'ingredient',
        name: 'Eggs',
        quantity: '20',
        unit: 'piece',
        ingredient: {
          id: 'eggs',
          name: 'Eggs',
          purchaseUnit: 'piece',
          purchaseQuantity: '1',
          purchasePriceMinor: 832,
          usableYieldPct: '100',
          conversions: [],
        },
      },
      {
        id: 'oil',
        kind: 'ingredient',
        name: 'Cooking oil',
        quantity: '1',
        unit: 'L',
        ingredient: {
          id: 'oil',
          name: 'Cooking oil',
          purchaseUnit: 'L',
          purchaseQuantity: '1',
          purchasePriceMinor: 10846,
          usableYieldPct: '100',
          conversions: [],
        },
      },
    ],
  };
}

function createFlourRecipe(
  quantity: string,
  unit: 'g' | 'cup',
  purchasePriceMinor = 6500,
  cupConversion?: { baseQuantity: string; baseUnit: 'g' },
): RecipeCostInput {
  return {
    ...recipe,
    portions: 1,
    batchYieldQuantity: '1',
    batchYieldUnit: 'portion',
    laborMinutes: '0',
    laborRateMinor: 0,
    overheadMode: 'none',
    overheadValue: '0',
    items: [
      {
        id: 'flour-line',
        kind: 'ingredient',
        name: 'All-purpose flour',
        quantity,
        unit,
        ingredient: {
          id: 'flour',
          name: 'All-purpose flour',
          purchaseUnit: 'kg',
          purchaseQuantity: '1',
          purchasePriceMinor,
          usableYieldPct: '100',
          conversions: cupConversion
            ? [{ fromUnit: 'cup', ...cupConversion }]
            : [],
        },
      },
    ],
    packaging: [],
  };
}

describe('recipe cost calculations', () => {
  it('applies a 5% waste buffer to the 100-portion fried chicken example', () => {
    const result = calculateRecipeCost(createFriedChickenRecipe(), '5', 2);

    expect(result.batchFoodCost.eq(new Decimal('2595.768'))).toBe(true);
    expect(result.foodCostPerPortion.eq(new Decimal('25.95768'))).toBe(true);
  });

  it('adjusts chicken cost for 90% usable yield before applying waste', () => {
    const result = calculateRecipeCost(createFriedChickenRecipe('90'), '5', 2);

    expect(result.breakdown[0]?.ingredientCalculation?.lineCost.eq(2297)).toBe(true);
    expect(result.breakdown[0]?.costPerPortion.eq(new Decimal('24.1185'))).toBe(true);
    expect(result.foodCostPerPortion.eq(new Decimal('28.36953'))).toBe(true);
  });

  it('converts 200 g of flour purchased by the kilogram', () => {
    const flourRecipe = createFlourRecipe('200', 'g');
    const result = calculateRecipeCost(flourRecipe, '0', 2);

    expect(result.breakdown[0]?.ingredientCalculation?.quantity.eq(200)).toBe(true);
    expect(result.breakdown[0]?.ingredientCalculation?.costPerBaseUnit.eq('0.065')).toBe(true);
    expect(result.foodCostPerPortion.eq(13)).toBe(true);
  });

  it('converts cups of flour with an ingredient-specific weight conversion', () => {
    const result = calculateRecipeCost(
      createFlourRecipe('2', 'cup', 6500, { baseQuantity: '120', baseUnit: 'g' }),
      '0',
      2,
      { cupMl: '250', tablespoonMl: '15' },
    );

    expect(result.breakdown[0]?.ingredientCalculation?.quantity.eq(240)).toBe(true);
    expect(result.foodCostPerPortion.eq('15.6')).toBe(true);
  });

  it('rejects cups of flour when no ingredient-specific weight conversion exists', () => {
    expect(() => calculateRecipeCost(createFlourRecipe('2', 'cup'), '0', 2)).toThrow(
      FamilyMismatchError,
    );
  });

  it('rejects grams of a sauce whose yield is measured in milliliters', () => {
    expect(() => calculateRecipeCost(createDishUsingSauce('100', 'g'), '0', 2)).toThrow(
      FamilyMismatchError,
    );
  });

  it.each([
    { fractionDigits: 0, expected: '200' },
    { fractionDigits: 3, expected: '0.2' },
  ])('uses the currency scale for $fractionDigits-decimal ingredient costs', ({
    fractionDigits,
    expected,
  }) => {
    const result = calculateRecipeCost(
      createFlourRecipe('200', 'g', 1000),
      '0',
      fractionDigits,
    );

    expect(result.foodCostPerPortion.eq(new Decimal(expected))).toBe(true);
  });

  it('keeps food cost separate and applies delivery-only packaging to delivery', () => {
    const result = calculateRecipeCost(recipe, '10', 2);

    expect(result.batchFoodCost.eq(new Decimal('11.1'))).toBe(true);
    expect(result.foodCostPerPortion.eq(new Decimal('5.55'))).toBe(true);
    expect(result.packagingCostByChannel['dine-in']?.eq(0)).toBe(true);
    expect(result.packagingCostByChannel.delivery?.eq(new Decimal('0.2'))).toBe(true);
    expect(result.breakdown).toHaveLength(1);
  });

  it('does not add legacy per-portion overhead to food cost', () => {
    const result = calculateRecipeCost(
      { ...recipe, overheadMode: 'flat', overheadValue: '100' },
      '10',
      2,
    );
    expect(result.foodCostPerPortion.eq(new Decimal('5.55'))).toBe(true);
  });

  it('derives 4.50 per piece from a 450.00 pack of 100', () => {
    const [line] = recipe.packaging;
    expect(line).toBeDefined();
    const result = calculateRecipeCost(
      { ...recipe, packaging: [{ ...line!, packPriceMinor: 45000 }] },
      '0',
      2,
    );

    expect(result.packagingCostByChannel.delivery?.eq(new Decimal('4.5'))).toBe(true);
  });

  it.each([
    { packPriceMinor: 450, fractionDigits: 0 },
    { packPriceMinor: 450000, fractionDigits: 3 },
  ])('uses the currency scale for $fractionDigits-decimal currencies', ({ packPriceMinor, fractionDigits }) => {
    const [line] = recipe.packaging;
    expect(line).toBeDefined();
    const result = calculateRecipeCost(
      { ...recipe, packaging: [{ ...line!, packPriceMinor }] },
      '0',
      fractionDigits,
    );

    expect(result.packagingCostByChannel.delivery?.eq(new Decimal('4.5'))).toBe(true);
  });

  it('rejects packaging lines on sub-recipes', () => {
    expect(() =>
      calculateRecipeCost({ ...recipe, isSubRecipe: true }, '0', 2),
    ).toThrow(InvalidPackagingOnSubRecipeError);
  });

  it('uses the whole 1000 ml batch cost for a 1 L sub-recipe line', () => {
    const sauce = calculateRecipeCost(createSauce(5), '0', 2);
    const dish = calculateRecipeCost(createDishUsingSauce('1', 'L'), '0', 2);

    expect(sauce.batchFoodCost.eq(new Decimal('0.05'))).toBe(true);
    expect(sauce.foodCostPerYieldUnit.eq(new Decimal('0.00005'))).toBe(true);
    expect(dish.batchFoodCost.eq(new Decimal('0.05'))).toBe(true);
    expect(dish.breakdown[0]?.costPerPortion.eq(new Decimal('0.05'))).toBe(true);
    expect(dish.breakdown[0]?.subRecipeCalculation?.quantity.eq(1000)).toBe(true);
    expect(dish.breakdown[0]?.subRecipeCalculation?.unit).toBe('ml');
    expect(
      dish.breakdown[0]?.subRecipeCalculation?.costPerBaseUnit.eq(
        new Decimal('0.00005'),
      ),
    ).toBe(true);
    expect(
      dish.breakdown[0]?.subRecipeCalculation?.lineCost.eq(
        new Decimal('0.05'),
      ),
    ).toBe(true);
  });

  it.each([
    { quantity: '1', unit: 'L' as const, expected: '0.05' },
    { quantity: '1000', unit: 'ml' as const, expected: '0.05' },
    { quantity: '250', unit: 'ml' as const, expected: '0.0125' },
    { quantity: '2', unit: 'tbsp' as const, expected: '0.0015' },
  ])('converts $quantity $unit of a sub-recipe to $expected', ({ quantity, unit, expected }) => {
    const result = calculateRecipeCost(
      createDishUsingSauce(quantity, unit),
      '0',
      2,
      { cupMl: '250', tablespoonMl: '15' },
    );

    expect(result.breakdown[0]?.costPerPortion.eq(new Decimal(expected))).toBe(true);
  });

  it('uses the configured US tablespoon size for a sauce conversion', () => {
    const result = calculateRecipeCost(
      createDishUsingSauce('2', 'tbsp'),
      '0',
      2,
      { cupMl: '240', tablespoonMl: '14.7868' },
    );

    expect(result.breakdown[0]?.costPerPortion.eq('0.00147868')).toBe(true);
  });

  it('calculates a nested sub-recipe inside another sub-recipe', () => {
    const leafSauce = createSauce(5);
    const nestedSauce: RecipeCostInput = {
      ...createSauce(5),
      id: 'nested-sauce',
      items: [
        {
          id: 'leaf-sauce-line',
          kind: 'recipe',
          name: 'Leaf sauce',
          quantity: '1000',
          unit: 'ml',
          detail: leafSauce,
        },
      ],
    };
    const dish: RecipeCostInput = {
      ...createDishUsingSauce('1', 'L'),
      items: [
        {
          id: 'nested-sauce-line',
          kind: 'recipe',
          name: 'Nested sauce',
          quantity: '1',
          unit: 'L',
          detail: nestedSauce,
        },
      ],
    };

    const result = calculateRecipeCost(dish, '0', 2);

    expect(result.foodCostPerPortion.eq('0.05')).toBe(true);
  });

  it('rejects a circular recipe reference during nested cost calculation', () => {
    const first: RecipeCostInput = { ...createSauce(5), id: 'first', items: [] };
    const second: RecipeCostInput = { ...createSauce(5), id: 'second', items: [] };
    first.items.push({
      id: 'second-line',
      kind: 'recipe',
      name: 'Second sauce',
      quantity: '1000',
      unit: 'ml',
      detail: second,
    });
    second.items.push({
      id: 'first-line',
      kind: 'recipe',
      name: 'First sauce',
      quantity: '1000',
      unit: 'ml',
      detail: first,
    });

    expect(() => calculateRecipeCost(first, '0', 2)).toThrow(RecipeCycleError);
  });

  it('scales a realistic 120.00 batch cost across 1000 ml', () => {
    const sauce = calculateRecipeCost(createSauce(12000), '0', 2);
    const dish = calculateRecipeCost(createDishUsingSauce('1', 'L', 12000), '0', 2);

    expect(sauce.foodCostPerYieldUnit.eq(new Decimal('0.12'))).toBe(true);
    expect(dish.breakdown[0]?.costPerPortion.eq(new Decimal('120'))).toBe(true);
  });

  it('treats a 0.05 per-ml rate as a 50.00 cost for 1 L', () => {
    const sauce = calculateRecipeCost(createSauce(5000), '0', 2);
    const dish = calculateRecipeCost(createDishUsingSauce('1', 'L', 5000), '0', 2);

    expect(sauce.foodCostPerYieldUnit.eq(new Decimal('0.05'))).toBe(true);
    expect(dish.breakdown[0]?.costPerPortion.eq(new Decimal('50'))).toBe(true);
  });

  it('applies the waste buffer once to ingredients inside a sub-recipe', () => {
    const result = calculateRecipeCost(createDishUsingSauce('0.01', 'L'), '5', 2);

    expect(
      result.breakdown[0]?.subRecipeCalculation?.costPerBaseUnit.eq(
        new Decimal('0.0000525'),
      ),
    ).toBe(true);
    expect(result.breakdown[0]?.costPerPortion.eq(new Decimal('0.000525'))).toBe(true);
    expect(result.foodCostPerPortion.eq(new Decimal('0.000525'))).toBe(true);
  });
});
