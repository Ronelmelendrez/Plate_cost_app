import { FlashList } from "@shopify/flash-list";
import { Decimal } from "decimal.js";
import { LinearGradient } from "expo-linear-gradient";
import { getLocales } from "expo-localization";
import { router, useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { SymbolView } from "expo-symbols";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  currencyFractionDigits,
  formatCurrency,
  formatUnitCost,
} from "@core/costing/money";
import {
  costPerUsableBaseUnit,
  getFriendlyUnitRate,
  purchaseBaseUnit,
  type UnitSystem,
} from "@core/costing/units";
import { createDrizzleClient } from "@core/db/client";
import {
  deleteIngredient,
  listIngredients,
  markIngredientRecent,
  setIngredientFavourite,
  type IngredientListItem,
} from "../data/ingredientRepository";
import {
  deletePackagingItem,
  listPackagingItems,
  markPackagingRecent,
  setPackagingFavourite,
  type PackagingItem,
} from "@features/packaging";
import { getAppSettings, type AppSettings } from "@features/settings";
import { Colors, HERO_BOTTOM, HERO_GRADIENT, HERO_TOP } from "@shared/theme";
import { SkeletonBlock, useToast } from "@shared/ui";

const localeInfo = getLocales()[0];
const deviceLocale = localeInfo?.languageTag ?? "en-US";
const deviceCurrency = localeInfo?.currencyCode ?? "USD";

function IngredientsLoadingSkeleton({ label }: { label: string }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      className="px-4 pt-4"
    >
      {[0, 1, 2, 3].map((item) => (
        <View
          key={item}
          className="mb-3 flex-row items-center gap-3 rounded-3xl border border-line bg-surface p-3 shadow-sm"
        >
          <SkeletonBlock className="h-12 w-12 shrink-0 rounded-2xl" />
          <View className="min-w-0 flex-1 gap-2">
            <SkeletonBlock className="h-4 w-3/4 rounded-full" />
            <SkeletonBlock className="h-3 w-1/2 rounded-full" />
            <SkeletonBlock className="h-3 w-2/3 rounded-full" />
          </View>
          <View className="items-end gap-2">
            <SkeletonBlock className="h-4 w-12 rounded-full" />
            <SkeletonBlock className="h-3 w-10 rounded-full" />
          </View>
          <SkeletonBlock className="h-11 w-11 shrink-0 rounded-full" />
        </View>
      ))}
    </View>
  );
}

function IngredientRow({
  ingredient,
  currency,
  locale,
  unitSystem,
  onPress,
  onToggleFavourite,
  onDelete,
}: {
  ingredient: IngredientListItem;
  currency: string;
  locale: string;
  unitSystem: UnitSystem;
  onPress: () => void;
  onToggleFavourite: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const fractionDigits = currencyFractionDigits(currency, locale);
  const purchaseConversion = ingredient.conversions.find(
    (conversion) => conversion.fromUnit === ingredient.purchaseUnit,
  );
  const costPerUnit = costPerUsableBaseUnit({
    priceMinor: ingredient.purchasePriceMinor,
    fractionDigits,
    purchaseQuantity: ingredient.purchaseQuantity,
    purchaseUnit: ingredient.purchaseUnit,
    usableYieldPct: ingredient.usableYieldPct,
    conversion: purchaseConversion,
  });
  const purchasePrice = new Decimal(ingredient.purchasePriceMinor).div(
    new Decimal(10).pow(fractionDigits),
  );
  const baseUnit = purchaseBaseUnit(
    ingredient.purchaseUnit,
    purchaseConversion,
  );
  const friendlyRate = getFriendlyUnitRate(costPerUnit, baseUnit, unitSystem);
  const price = formatCurrency(purchasePrice, currency, locale);
  const unitCost = formatUnitCost(friendlyRate.cost, currency, locale);
  const quantityAndUnit = `${ingredient.purchaseQuantity} ${t(`units.${ingredient.purchaseUnit}`)}`;
  const accessibleName = t("ingredients.ingredientDetail", {
    name: ingredient.name,
    quantity: ingredient.purchaseQuantity,
    unit: t(`units.${ingredient.purchaseUnit}`),
    price,
    cost: unitCost,
    baseUnit: t(`units.${friendlyRate.unit}`),
    yield: ingredient.usableYieldPct,
  });

  return (
    <View className="mb-3 flex-row items-center gap-3 rounded-3xl border border-line bg-surface p-3 shadow-sm">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibleName}
        onPress={onPress}
        className="min-h-14 flex-1 flex-row items-center gap-3"
      >
        <View className="h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brandSoft">
          <SymbolView
            name={{
              ios: "basket.fill",
              android: "shopping_basket",
              web: "shopping_basket",
            }}
            tintColor={Colors.light.tint}
            size={22}
          />
        </View>

        <View className="min-w-0 flex-1 gap-1">
          <Text
            numberOfLines={1}
            className="font-inter-bold text-[16px] leading-[20px] text-ink"
          >
            {ingredient.name}
          </Text>
          <Text
            numberOfLines={1}
            className="font-inter text-[13px] leading-[18px] text-muted"
          >
            {unitCost} / {t(`units.${friendlyRate.unit}`)}
            {" · "}
            {quantityAndUnit}
          </Text>
        </View>

        <View className="shrink-0 items-end gap-0.5">
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            className="font-inter-extrabold text-[15px] leading-[20px] text-ink"
          >
            {price}
          </Text>
          <View className="rounded-full bg-brandSoft px-2 py-0.5">
            <Text
              numberOfLines={1}
              className="font-inter-semibold text-[10px] text-brand"
            >
              {t(`units.${ingredient.purchaseUnit}`)}
            </Text>
          </View>
        </View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          ingredient.isFavourite
            ? t("ingredients.removeFavourite")
            : t("ingredients.addFavourite")
        }
        onPress={onToggleFavourite}
        className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-bg"
      >
        <SymbolView
          name={
            ingredient.isFavourite
              ? { ios: "heart.fill", android: "favorite", web: "favorite" }
              : {
                  ios: "heart",
                  android: "favorite_border",
                  web: "favorite_border",
                }
          }
          tintColor={
            ingredient.isFavourite
              ? Colors.light.tint
              : Colors.light.tabIconDefault
          }
          size={20}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("ingredients.deleteIngredient", {
          name: ingredient.name,
        })}
        onPress={onDelete}
        className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-badSoft"
      >
        <SymbolView
          name={{ ios: "trash", android: "delete", web: "delete" }}
          tintColor={Colors.light.bad}
          size={20}
        />
      </Pressable>
    </View>
  );
}

function PackagingLibraryRow({
  item,
  currency,
  locale,
  onPress,
  onToggleFavourite,
  onDelete,
}: {
  item: PackagingItem;
  currency: string;
  locale: string;
  onPress: () => void;
  onToggleFavourite: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const fractionDigits = currencyFractionDigits(currency, locale);
  const packPrice = new Decimal(item.packPriceMinor).div(
    new Decimal(10).pow(fractionDigits),
  );
  const costPerPiece = packPrice.div(item.piecesPerPack);

  return (
    <View className="mb-3 flex-row items-center gap-3 rounded-3xl border border-line bg-surface p-3 shadow-sm">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("packaging.itemSummary", {
          name: item.name,
          cost: formatUnitCost(costPerPiece, currency, locale),
          count: item.piecesPerPack,
        })}
        onPress={onPress}
        className="min-h-14 min-w-0 flex-1 flex-row items-center gap-3"
      >
        <View className="h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brandSoft">
          <SymbolView
            name={{
              ios: "shippingbox.fill",
              android: "inventory_2",
              web: "inventory_2",
            }}
            tintColor={Colors.light.tint}
            size={22}
          />
        </View>

        <View className="min-w-0 flex-1 gap-1">
          <Text
            numberOfLines={1}
            className="font-inter-bold text-[16px] leading-[20px] text-ink"
          >
            {item.name}
          </Text>
          <Text
            numberOfLines={1}
            className="font-inter text-[13px] leading-[18px] text-muted"
          >
            {t("packaging.costPerPiece", {
              cost: formatUnitCost(costPerPiece, currency, locale),
            })}
            {" · "}
            {t("packaging.packSize", { count: item.piecesPerPack })}
          </Text>
        </View>

        <View className="shrink-0 items-end gap-0.5">
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            className="font-inter-extrabold text-[15px] leading-[20px] text-ink"
          >
            {formatCurrency(packPrice, currency, locale)}
          </Text>
          <View className="rounded-full bg-brandSoft px-2 py-0.5">
            <Text
              numberOfLines={1}
              className="font-inter-semibold text-[10px] text-brand"
            >
              {t("packaging.packPrice")}
            </Text>
          </View>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          item.isFavourite
            ? t("ingredients.removeFavourite")
            : t("ingredients.addFavourite")
        }
        onPress={onToggleFavourite}
        className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-bg"
      >
        <SymbolView
          name={
            item.isFavourite
              ? { ios: "heart.fill", android: "favorite", web: "favorite" }
              : {
                  ios: "heart",
                  android: "favorite_border",
                  web: "favorite_border",
                }
          }
          tintColor={
            item.isFavourite ? Colors.light.tint : Colors.light.tabIconDefault
          }
          size={20}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("packaging.deleteItem", { name: item.name })}
        onPress={onDelete}
        className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-badSoft"
      >
        <SymbolView
          name={{ ios: "trash", android: "delete", web: "delete" }}
          tintColor={Colors.light.bad}
          size={20}
        />
      </Pressable>
    </View>
  );
}

type ItemToDelete =
  | { kind: "ingredient"; item: IngredientListItem }
  | { kind: "packaging"; item: PackagingItem };

export default function IngredientsScreen() {
  const sqlite = useSQLiteContext();
  const database = useMemo(() => createDrizzleClient(sqlite), [sqlite]);
  const { t } = useTranslation();
  const { showSuccess } = useToast();
  const [ingredients, setIngredients] = useState<IngredientListItem[]>([]);
  const [packagingItems, setPackagingItems] = useState<PackagingItem[]>([]);
  const [libraryView, setLibraryView] = useState<"ingredients" | "packaging">(
    "ingredients",
  );
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [search, setSearch] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [itemToDelete, setItemToDelete] = useState<ItemToDelete | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadLibrary = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      setAppSettings(await getAppSettings(database));
      if (libraryView === "ingredients") {
        setIngredients(await listIngredients(database, search));
      } else {
        setPackagingItems(await listPackagingItems(database, search));
      }
    } catch (loadError) {
      console.error("Unable to load ingredients.", loadError);
      setError(t("ingredients.loadError"));
    } finally {
      setIsLoading(false);
    }
  }, [database, libraryView, search, t]);

  const currency = appSettings?.currencyCode ?? deviceCurrency;
  const locale = appSettings?.locale ?? deviceLocale;

  useFocusEffect(
    useCallback(() => {
      void loadLibrary();
    }, [loadLibrary]),
  );

  const openIngredient = async (ingredient: IngredientListItem) => {
    try {
      await markIngredientRecent(database, ingredient.id);
    } catch (updateError) {
      console.error("Unable to update recent ingredient.", updateError);
      setError(t("ingredients.updateError"));
    }
    router.push(`/ingredient/${ingredient.id}`);
  };

  const toggleFavourite = async (ingredient: IngredientListItem) => {
    try {
      await setIngredientFavourite(
        database,
        ingredient.id,
        !ingredient.isFavourite,
      );
      await loadLibrary();
    } catch (updateError) {
      console.error("Unable to update ingredient favourite.", updateError);
      setError(t("ingredients.updateError"));
    }
  };

  const openPackaging = async (item: PackagingItem) => {
    try {
      await markPackagingRecent(database, item.id);
    } catch (updateError) {
      console.error("Unable to update recent packaging.", updateError);
      setError(t("packaging.updateError"));
    }
    router.push({ pathname: "/packaging/[id]", params: { id: item.id } });
  };

  const togglePackagingFavourite = async (item: PackagingItem) => {
    try {
      await setPackagingFavourite(database, item.id, !item.isFavourite);
      await loadLibrary();
    } catch (updateError) {
      console.error("Unable to update packaging favourite.", updateError);
      setError(t("packaging.updateError"));
    }
  };

  const confirmDeletion = useCallback(
    (item: ItemToDelete) => {
      if (deletingItemId === null) {
        setItemToDelete(item);
      }
    },
    [deletingItemId],
  );

  const removeItem = useCallback(async () => {
    if (!itemToDelete || deletingItemId !== null) {
      return;
    }

    setError("");
    setDeleteError("");
    setDeletingItemId(itemToDelete.item.id);
    try {
      if (itemToDelete.kind === "ingredient") {
        await deleteIngredient(database, itemToDelete.item.id);
      } else {
        await deletePackagingItem(database, itemToDelete.item.id);
      }
      setItemToDelete(null);
      await loadLibrary();
      showSuccess(
        t(itemToDelete.kind === "ingredient" ? "ingredients.deleted" : "packaging.deleted"),
      );
    } catch (deleteFailure) {
      console.error(`Unable to delete ${itemToDelete.kind}.`, deleteFailure);
      setItemToDelete(null);
      setDeleteError(
        t(
          itemToDelete.kind === "ingredient"
            ? "ingredients.deleteError"
            : "packaging.deleteError",
        ),
      );
    } finally {
      setDeletingItemId(null);
    }
  }, [database, deletingItemId, itemToDelete, loadLibrary, showSuccess, t]);

  const isIngredientsView = libraryView === "ingredients";
  const visibleCount = isIngredientsView
    ? ingredients.length
    : packagingItems.length;
  const hasItems = visibleCount > 0;
  const listData = isIngredientsView ? ingredients : packagingItems;
  const searchLabel = t(
    isIngredientsView ? "ingredients.search" : "packaging.search",
  );
  const toggleSearch = () => {
    if (isSearchOpen) {
      setSearch("");
    }
    setIsSearchOpen(!isSearchOpen);
  };

  const listHeader = (
    <View>
      {/* Continues the hero gradient so the section heading floats over it. */}
      <LinearGradient
        colors={[HERO_BOTTOM, Colors.light.background] as const}
        locations={[0.25, 1]}
        style={{ height: hasItems ? 140 : 72 }}
      />

      {hasItems ? (
        <View
          className="-mt-40 flex-row items-center justify-between px-4"
          style={{ minHeight: 64 }}
        >
          <Text className="font-inter-extrabold text-[18px] text-white">
            {t(
              isIngredientsView
                ? "ingredients.listHeading"
                : "packaging.listHeading",
            )}
          </Text>
          <View className="rounded-full border border-white/30 bg-white/15 px-2.5 py-1">
            <Text className="font-inter-bold text-[11px] text-white">
              {t(
                isIngredientsView
                  ? "ingredients.totalCount"
                  : "packaging.totalCount",
                {
                  count: visibleCount,
                },
              )}
            </Text>
          </View>
        </View>
      ) : null}

      <View className="mt-2 gap-3 px-4">
        {error || deleteError ? (
          <View className="rounded-2xl border border-line bg-badSoft p-3.5">
            <Text
              accessibilityRole="alert"
              className="font-inter text-[14px] leading-[20px] text-bad"
            >
              {error || deleteError}
            </Text>
            {error ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("ingredients.retry")}
                onPress={() => void loadLibrary()}
                className="min-h-11 justify-center"
              >
                <Text className="font-inter-semibold text-[14px] text-brand">
                  {t("ingredients.retry")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1"
      style={{ backgroundColor: HERO_TOP }}
    >
      <LinearGradient
        colors={HERO_GRADIENT}
        style={{ paddingHorizontal: 16, paddingBottom: 16, paddingTop: 8 }}
      >
        <View className="flex-row items-center justify-between gap-3">
          <Text
            accessibilityRole="header"
            className="flex-1 font-inter-extrabold text-[30px] leading-[36px] text-white"
          >
            {t("ingredients.title")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isSearchOpen ? t("ingredients.clearSearch") : searchLabel
            }
            onPress={toggleSearch}
            className="h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/15"
          >
            <SymbolView
              name={
                isSearchOpen
                  ? { ios: "xmark", android: "close", web: "close" }
                  : {
                      ios: "magnifyingglass",
                      android: "search",
                      web: "search",
                    }
              }
              tintColor="#FFFFFF"
              size={20}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(
              isIngredientsView
                ? "ingredients.addIngredient"
                : "packaging.addItem",
            )}
            onPress={() =>
              isIngredientsView
                ? router.push("/ingredient/new")
                : router.push({
                    pathname: "/packaging/[id]",
                    params: { id: "new" },
                  })
            }
            className="h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/15"
          >
            <SymbolView
              name={{ ios: "plus", android: "add", web: "add" }}
              tintColor="#FFFFFF"
              size={24}
            />
          </Pressable>
        </View>

        {isSearchOpen ? (
          <View className="mt-3 flex-row items-center rounded-2xl bg-surface px-2 shadow-md">
            <SymbolView
              name={{ ios: "magnifyingglass", android: "search", web: "search" }}
              tintColor={Colors.light.tabIconDefault}
              size={18}
            />
            <TextInput
              accessibilityLabel={searchLabel}
              value={search}
              onChangeText={setSearch}
              placeholder={searchLabel}
              placeholderTextColor={Colors.light.tabIconDefault}
              returnKeyType="search"
              className="min-h-11 min-w-0 flex-1 px-1 py-0 font-inter text-[13px] text-ink"
            />
            {search ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("ingredients.clearSearch")}
                onPress={() => setSearch("")}
                className="h-11 w-10 items-center justify-center"
              >
                <SymbolView
                  name={{
                    ios: "xmark.circle.fill",
                    android: "cancel",
                    web: "cancel",
                  }}
                  tintColor={Colors.light.tabIconDefault}
                  size={18}
                />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <Text className="mt-1 font-inter text-[13px] leading-[18px] text-white">
          {t(isIngredientsView ? "ingredients.subtitle" : "packaging.subtitle")}
        </Text>

        <View className="mt-3 flex-row rounded-2xl border border-white/30 bg-white/15 p-1">
          {(["ingredients", "packaging"] as const).map((view) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: libraryView === view }}
              key={view}
              onPress={() => setLibraryView(view)}
              className={`min-h-10 min-w-0 flex-1 items-center justify-center rounded-xl px-2 ${
                libraryView === view ? "bg-surface" : ""
              }`}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                className={`font-inter-semibold text-sm ${
                  libraryView === view ? "text-brand" : "text-white"
                }`}
              >
                {t(
                  view === "ingredients"
                    ? "ingredients.title"
                    : "packaging.title",
                )}
              </Text>
            </Pressable>
          ))}
        </View>
      </LinearGradient>

      <FlashList<IngredientListItem | PackagingItem>
        data={listData}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) =>
          "purchaseUnit" in item ? (
            <IngredientRow
              ingredient={item}
              currency={currency}
              locale={locale}
              unitSystem={appSettings?.unitSystem ?? "metric"}
              onPress={() => void openIngredient(item)}
              onToggleFavourite={() => void toggleFavourite(item)}
              onDelete={() => confirmDeletion({ kind: "ingredient", item })}
            />
          ) : (
            <PackagingLibraryRow
              item={item}
              currency={currency}
              locale={locale}
              onPress={() => void openPackaging(item)}
              onToggleFavourite={() => void togglePackagingFavourite(item)}
              onDelete={() => confirmDeletion({ kind: "packaging", item })}
            />
          )
        }
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          isLoading ? (
            <IngredientsLoadingSkeleton label={t("ingredients.loading")} />
          ) : search.trim() ? (
            <View className="items-center gap-2 px-4 py-8">
              <Text className="text-center font-inter text-[14px] text-muted">
                {t("ingredients.noResults")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("ingredients.clearSearch")}
                onPress={() => setSearch("")}
                className="min-h-11 justify-center"
              >
                <Text className="font-inter-semibold text-[14px] text-brand">
                  {t("ingredients.clearSearch")}
                </Text>
              </Pressable>
            </View>
          ) : isIngredientsView ? (
            <View className="items-center gap-2 px-6 py-10">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-brandSoft">
                <SymbolView
                  name={{
                    ios: "basket.fill",
                    android: "shopping_basket",
                    web: "shopping_basket",
                  }}
                  tintColor={Colors.light.tint}
                  size={26}
                />
              </View>
              <Text className="mt-1 font-inter-bold text-[17px] text-ink">
                {t("ingredients.emptyTitle")}
              </Text>
              <Text className="text-center font-inter text-[14px] leading-[20px] text-muted">
                {t("ingredients.emptyBody")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("ingredients.addIngredient")}
                onPress={() => router.push("/ingredient/new")}
                className="mt-2 min-h-12 items-center justify-center rounded-2xl bg-brand px-6 shadow-sm"
              >
                <Text className="font-inter-semibold text-[15px] text-white">
                  {t("ingredients.addIngredient")}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View className="items-center gap-2 px-6 py-10">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-brandSoft">
                <SymbolView
                  name={{
                    ios: "shippingbox.fill",
                    android: "inventory_2",
                    web: "inventory_2",
                  }}
                  tintColor={Colors.light.tint}
                  size={26}
                />
              </View>
              <Text className="mt-1 font-inter-bold text-[17px] text-ink">
                {t("packaging.emptyTitle")}
              </Text>
              <Text className="text-center font-inter text-[14px] leading-[20px] text-muted">
                {t("packaging.emptyBody")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("packaging.addItem")}
                onPress={() =>
                  router.push({
                    pathname: "/packaging/[id]",
                    params: { id: "new" },
                  })
                }
                className="mt-2 min-h-12 items-center justify-center rounded-2xl bg-brand px-6 shadow-sm"
              >
                <Text className="font-inter-semibold text-[15px] text-white">
                  {t("packaging.addItem")}
                </Text>
              </Pressable>
            </View>
          )
        }
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}
        style={{ flex: 1, backgroundColor: Colors.light.background }}
      />
      <Modal
        visible={itemToDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (deletingItemId === null) {
            setItemToDelete(null);
          }
        }}
      >
        <View className="flex-1 items-center justify-center bg-black/40 px-6">
          <View
            accessibilityViewIsModal
            className="w-full max-w-md gap-3 rounded-3xl border border-line bg-surface p-5"
          >
            <Text
              accessibilityRole="header"
              className="font-inter-bold text-lg text-ink"
            >
              {t("ingredients.deleteConfirmTitle")}
            </Text>
            <Text className="font-inter text-[14px] leading-5 text-muted">
              {itemToDelete
                ? t(
                    itemToDelete.kind === "ingredient"
                      ? "ingredients.deleteConfirmMessage"
                      : "packaging.deleteConfirmMessage",
                    { name: itemToDelete.item.name },
                  )
                : ""}
            </Text>
            <View className="mt-1 flex-row justify-end gap-3">
              <Pressable
                accessibilityRole="button"
                onPress={() => setItemToDelete(null)}
                disabled={deletingItemId !== null}
                className="min-h-12 items-center justify-center rounded-xl px-4"
              >
                <Text className="font-inter-semibold text-[14px] text-muted">
                  {t("recipes.cancelDelete")}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void removeItem()}
                disabled={deletingItemId !== null}
                className="min-h-12 items-center justify-center rounded-xl bg-bad px-5"
              >
                <Text className="font-inter-semibold text-[14px] text-white">
                  {t("recipes.delete")}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
