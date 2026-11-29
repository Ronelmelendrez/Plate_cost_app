import { describe, expect, it } from 'vitest';

import { detectCycle, type RecipeEdge } from './cycleCheck';

describe('detectCycle', () => {
  const edges: RecipeEdge[] = [
    { recipeId: 'sauce-a', childRecipeId: 'sauce-b' },
    { recipeId: 'sauce-b', childRecipeId: 'sauce-c' },
  ];

  it('blocks a direct self-reference', () => {
    expect(detectCycle('sauce-a', 'sauce-a', edges)).toBe(true);
  });

  it('blocks a reference that would create a transitive cycle', () => {
    expect(detectCycle('sauce-c', 'sauce-a', edges)).toBe(true);
  });

  it('allows a sub-recipe link without a path back to the parent', () => {
    expect(detectCycle('dish', 'sauce-a', edges)).toBe(false);
  });
});
