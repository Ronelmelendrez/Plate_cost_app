// Public API of the ingredients feature. Other features import from here only.
export { default as IngredientsScreen } from './screens/IngredientsScreen';
export { default as IngredientDetailScreen } from './screens/IngredientDetailScreen';
export {
  deleteIngredient,
  getIngredient,
  getIngredientConversions,
  getIngredientPriceHistory,
  listIngredients,
  markIngredientRecent,
  saveIngredient,
  setIngredientFavourite,
} from './data/ingredientRepository';
export type {
  Ingredient,
  IngredientConversion,
  IngredientInput,
  IngredientListItem,
  IngredientPriceRecord,
} from './data/ingredientRepository';
