import { FlashList } from "@shopify/flash-list";
import { Decimal } from "decimal.js";
import { LinearGradient } from "expo-linear-gradient";
import { getLocales } from "expo-localization";
import { router, useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { SymbolView } from "expo-symbols";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  Image,
  Modal,
  PanResponder,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { currencyFractionDigits, formatUnitCost } from "@core/costing/money";
import { getFriendlyUnitRate, type UnitSystem } from "@core/costing/units";
import { createDrizzleClient } from "@core/db/client";
import {
  deleteRecipe,
  listRecipeSummaries,
  type RecipeSummary,
} from "@features/recipes/data/recipeRepository";
import { removeStoredRecipeImage } from "@features/recipes/data/recipeImages";
import { getAppSettings, type AppSettings } from "@features/settings";
import { Colors, HERO_BOTTOM, HERO_GRADIENT, HERO_TOP } from "@shared/theme";

type RecipeTypeFilter = "dish" | "sub-recipe";
const DELETE_ACTION_WIDTH = 84;

const localeInfo = getLocales()[0];
const deviceLocale = localeInfo?.languageTag ?? "en-US";
const deviceCurrency = localeInfo?.currencyCode ?? "USD";

function RecipeCard({
  summary,
  currency,
  locale,
  unitSystem,
  onPress,
  onDelete,
  isDeleting,
}: {
  summary: RecipeSummary;
  currency: string;
  locale: string;
  unitSystem: UnitSystem;
  onPress: () => void;
  onDelete: () => void;
  isDeleting: boolean;
}) {
  const { t } = useTranslation();
  const [isDeleteActionOpen, setIsDeleteActionOpen] = useState(false);
  const [translateX] = useState(() => new Animated.Value(0));
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dx) > 10 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
        onPanResponderMove: (_event, gesture) => {
          const startX = isDeleteActionOpen ? -DELETE_ACTION_WIDTH : 0;
          translateX.setValue(
            Math.max(
              -DELETE_ACTION_WIDTH,
              Math.min(0, startX + gesture.dx),
            ),
          );
        },
        onPanResponderRelease: (_event, gesture) => {
          const startX = isDeleteActionOpen ? -DELETE_ACTION_WIDTH : 0;
          const shouldOpen = startX + gesture.dx < -DELETE_ACTION_WIDTH / 2;
          setIsDeleteActionOpen(shouldOpen);
          Animated.spring(translateX, {
            toValue: shouldOpen ? -DELETE_ACTION_WIDTH : 0,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: isDeleteActionOpen ? -DELETE_ACTION_WIDTH : 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [isDeleteActionOpen, translateX],
  );
  const isSubRecipe = summary.recipe.isSubRecipe;
  const rawCost = summary.costPerUnit
    ? new Decimal(summary.costPerUnit)
    : undefined;
  const yieldUnit = summary.recipe.batchYieldUnit;
  const friendlyRate =
    rawCost && isSubRecipe && yieldUnit !== "portion"
      ? getFriendlyUnitRate(rawCost, yieldUnit, unitSystem)
      : undefined;
  const cost = rawCost
    ? formatUnitCost(friendlyRate?.cost ?? rawCost, currency, locale)
    : t("recipes.costUnavailable");
  const costLabel = !rawCost
    ? t("recipes.unitMismatchListHint")
    : friendlyRate
      ? t("recipes.friendlyYieldUnitLabel", {
          unit: t(`units.${friendlyRate.unit}`),
        })
      : isSubRecipe
        ? t("recipes.costPerYieldUnit")
        : t("recipes.costPerPortion");
  const typeLabel = isSubRecipe
    ? t("recipes.subRecipeType")
    : t("recipes.dishType");
  const accessibilityLabel = t("recipes.recipeSummary", {
    name: summary.recipe.name,
    type: typeLabel,
    cost,
    count: summary.itemCount,
  });
  return (
    <View className="mx-2 mb-4 flex-1 rounded-3xl shadow-sm">
      <View
        {...panResponder.panHandlers}
        className="overflow-hidden rounded-3xl"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("recipes.deleteRecipe", {
            name: summary.recipe.name,
          })}
          accessibilityElementsHidden={!isDeleteActionOpen}
          importantForAccessibility={
            isDeleteActionOpen ? "auto" : "no-hide-descendants"
          }
          pointerEvents={isDeleteActionOpen ? "auto" : "none"}
          onPress={onDelete}
          disabled={isDeleting}
          className="absolute bottom-0 right-0 top-0 w-[84px] items-center justify-center gap-1 bg-bad"
        >
          <SymbolView
            name={{ ios: "trash", android: "delete", web: "delete" }}
            tintColor="#FFFFFF"
            size={20}
          />
          <Text className="font-inter-semibold text-[11px] text-white">
            {t("recipes.delete")}
          </Text>
        </Pressable>
        <Animated.View
          style={{ transform: [{ translateX }], width: "100%" }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityHint={t("recipes.swipeLeftDeleteHint")}
            onPress={onPress}
            disabled={isDeleting}
            className="w-full rounded-3xl border border-line bg-surface"
          >
            <View
              className="relative w-full overflow-hidden rounded-t-3xl bg-brandSoft"
              style={{ aspectRatio: 1 }}
            >
              {!isSubRecipe && summary.recipe.imageUri ? (
                <Image
                  accessibilityLabel={summary.recipe.name}
                  source={{ uri: summary.recipe.imageUri }}
                  resizeMode="cover"
                  className="h-full w-full"
                />
              ) : (
                <View
                  className={`h-full w-full items-center justify-center ${
                    isSubRecipe ? "bg-warnSoft" : "bg-brandSoft"
                  }`}
                >
                  <SymbolView
                    name={
                      isSubRecipe
                        ? {
                            ios: "square.stack.3d.up",
                            android: "layers",
                            web: "layers",
                          }
                        : {
                            ios: "fork.knife",
                            android: "restaurant_menu",
                            web: "restaurant_menu",
                          }
                    }
                    tintColor={
                      isSubRecipe ? Colors.light.warn : Colors.light.tint
                    }
                    size={36}
                  />
                </View>
              )}
              <View className="absolute left-3 top-3 rounded-full border border-line bg-surface px-2.5 py-1">
                <Text className="font-inter-semibold text-[10px] text-ink">
                  {typeLabel}
                </Text>
              </View>
            </View>

            <View className="h-36 justify-between p-3">
              <View className="gap-1.5">
                <Text
                  numberOfLines={2}
                  className="min-h-10 font-inter-bold text-[15px] leading-[20px] text-ink"
                >
                  {summary.recipe.name}
                </Text>
                <Text
                  numberOfLines={1}
                  className="font-inter text-[11px] text-muted"
                >
                  {t("recipes.itemsCount", { count: summary.itemCount })}
                </Text>
              </View>

              <View className="flex-row items-end justify-between gap-2 border-t border-line pt-2">
                <View className="min-w-0 flex-1">
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                    className="font-inter-semibold text-[10px] text-muted"
                  >
                    {costLabel}
                  </Text>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.6}
                    className="font-inter-extrabold text-[17px] leading-[22px] text-ink"
                  >
                    {cost}
                  </Text>
                </View>
                <View className="h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brandSoft">
                  <SymbolView
                    name={{
                      ios: "chevron.right",
                      android: "chevron_right",
                      web: "chevron_right",
                    }}
                    tintColor={Colors.light.tabIconDefault}
                    size={16}
                  />
                </View>
              </View>
            </View>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

export default function RecipesScreen() {
  const sqlite = useSQLiteContext();
  const database = useMemo(() => createDrizzleClient(sqlite), [sqlite]);
  const { t } = useTranslation();
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [summaries, setSummaries] = useState<RecipeSummary[]>([]);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<RecipeTypeFilter>("dish");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteWarning, setDeleteWarning] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [deletingRecipeId, setDeletingRecipeId] = useState<string | null>(null);
  const [recipeToDelete, setRecipeToDelete] = useState<RecipeSummary | null>(
    null,
  );

  const loadRecipes = useCallback(async () => {
    setError("");
    setDeleteError("");
    setIsLoading(true);
    try {
      const currentSettings = await getAppSettings(database);
      setAppSettings(currentSettings);
      setSummaries(
        await listRecipeSummaries(
          database,
          currencyFractionDigits(
            currentSettings.currencyCode,
            currentSettings.locale,
          ),
        ),
      );
    } catch (loadError) {
      console.error("Unable to load recipes.", loadError);
      setError(t("recipes.loadError"));
    } finally {
      setIsLoading(false);
    }
  }, [database, t]);

  useFocusEffect(
    useCallback(() => {
      void loadRecipes();
    }, [loadRecipes]),
  );

  const searched = summaries.filter((summary) =>
    summary.recipe.name
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  const searchedDishes = searched.filter(
    (summary) => !summary.recipe.isSubRecipe,
  );
  const searchedSubRecipes = searched.filter(
    (summary) => summary.recipe.isSubRecipe,
  );
  const visibleRecipes =
    typeFilter === "dish" ? searchedDishes : searchedSubRecipes;
  const currency = appSettings?.currencyCode ?? deviceCurrency;
  const locale = appSettings?.locale ?? deviceLocale;

  const hasVisibleRecipes = visibleRecipes.length > 0;

  const toggleSearch = () => {
    if (isSearchOpen) {
      setQuery("");
    }
    setIsSearchOpen(!isSearchOpen);
  };

  const openNewRecipe = (type: "dish" | "sub-recipe") => {
    router.push({ pathname: "/recipe/[id]", params: { id: "new", type } });
  };

  const removeRecipe = useCallback(
    async (summary: RecipeSummary) => {
      setError("");
      setDeleteError("");
      setDeleteWarning("");
      setDeletingRecipeId(summary.recipe.id);
      let imageUri: string | null;
      try {
        imageUri = await deleteRecipe(database, summary.recipe.id);
      } catch (deleteError) {
        console.error("Unable to delete recipe.", deleteError);
        setDeleteError(t("recipes.deleteError"));
        setDeletingRecipeId(null);
        return;
      }

      let imageCleanupFailed = false;
      if (imageUri) {
        try {
          await removeStoredRecipeImage(imageUri);
        } catch (imageError) {
          console.error("Unable to remove deleted recipe image.", imageError);
          imageCleanupFailed = true;
        }
      }

      await loadRecipes();
      setDeletingRecipeId(null);
      if (imageCleanupFailed) {
        setDeleteWarning(t("recipes.photoDeleteError"));
      }
    },
    [database, loadRecipes, t],
  );

  const confirmRecipeDeletion = useCallback(
    (summary: RecipeSummary) => {
      setRecipeToDelete(summary);
    },
    [],
  );

  const listHeader = (
    <View>
      {/* Continues the hero gradient behind the section heading. */}
      <LinearGradient
        colors={[HERO_BOTTOM, Colors.light.background] as const}
        locations={[0.25, 1]}
        style={{ height: hasVisibleRecipes ? 140 : 72 }}
      />

      {hasVisibleRecipes ? (
        <View
          className="-mt-40 flex-row items-center justify-between px-4"
          style={{ minHeight: 64 }}
        >
          <Text className="font-inter-extrabold text-[18px] text-white">
            {t("recipes.listHeading")}
          </Text>
          <View className="rounded-full border border-white/30 bg-white/15 px-2.5 py-1">
            <Text className="font-inter-bold text-[11px] text-white">
              {t("recipes.totalCount", { count: visibleRecipes.length })}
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
                accessibilityLabel={t("recipes.retry")}
                onPress={() => void loadRecipes()}
                className="min-h-11 justify-center"
              >
                <Text className="font-inter-semibold text-[14px] text-brand">
                  {t("recipes.retry")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {deleteWarning ? (
          <View className="rounded-2xl border border-line bg-warnSoft p-3.5">
            <Text
              accessibilityRole="alert"
              className="font-inter text-[14px] leading-[20px] text-warn"
            >
              {deleteWarning}
            </Text>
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
            {t("recipes.title")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isSearchOpen ? t("recipes.clearSearch") : t("recipes.search")
            }
            onPress={toggleSearch}
            className="h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/15"
          >
            <SymbolView
              name={
                isSearchOpen
                  ? { ios: "xmark", android: "close", web: "close" }
                  : { ios: "magnifyingglass", android: "search", web: "search" }
              }
              tintColor="#FFFFFF"
              size={20}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(
              typeFilter === "dish"
                ? "recipes.addRecipe"
                : "recipes.addSubRecipe",
            )}
            onPress={() => openNewRecipe(typeFilter)}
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
              name={{
                ios: "magnifyingglass",
                android: "search",
                web: "search",
              }}
              tintColor={Colors.light.tabIconDefault}
              size={18}
            />
            <TextInput
              accessibilityLabel={t("recipes.search")}
              value={query}
              onChangeText={setQuery}
              placeholder={t("recipes.search")}
              placeholderTextColor={Colors.light.tabIconDefault}
              returnKeyType="search"
              className="min-h-11 min-w-0 flex-1 px-1 py-0 font-inter text-[13px] text-ink"
            />
            {query ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("recipes.clearSearch")}
                onPress={() => setQuery("")}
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
          {t("recipes.subtitle")}
        </Text>
        <Text className="font-inter text-[12px] leading-[16px] text-white/80">
          {t("recipes.swipeLeftDeleteHint")}
        </Text>

        <View className="mt-3 flex-row rounded-2xl border border-white/30 bg-white/15 p-1">
          {(["dish", "sub-recipe"] as const).map((view) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: typeFilter === view }}
              key={view}
              onPress={() => setTypeFilter(view)}
              className={`min-h-10 min-w-0 flex-1 items-center justify-center rounded-xl px-2 ${
                typeFilter === view ? "bg-surface" : ""
              }`}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                className={`font-inter-semibold text-sm ${
                  typeFilter === view ? "text-brand" : "text-white"
                }`}
              >
                {t(
                  view === "dish"
                    ? "recipes.mainDishes"
                    : "recipes.subRecipesTab",
                )}
              </Text>
            </Pressable>
          ))}
        </View>
      </LinearGradient>

      <FlashList
        data={visibleRecipes}
        numColumns={2}
        keyExtractor={(item) => item.recipe.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <RecipeCard
            summary={item}
            currency={currency}
            locale={locale}
            unitSystem={appSettings?.unitSystem ?? "metric"}
            onPress={() => router.push(`/recipe/${item.recipe.id}`)}
            onDelete={() => confirmRecipeDeletion(item)}
            isDeleting={deletingRecipeId !== null}
          />
        )}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          isLoading ? (
            <Text className="py-8 text-center font-inter text-[15px] text-muted">
              {t("recipes.loading")}
            </Text>
          ) : !query.trim() ? (
            <View className="items-center gap-2 px-6 py-10">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-brandSoft">
                <SymbolView
                  name={
                    typeFilter === "sub-recipe"
                      ? {
                          ios: "square.stack.3d.up",
                          android: "layers",
                          web: "layers",
                        }
                      : {
                          ios: "fork.knife",
                          android: "restaurant_menu",
                          web: "restaurant_menu",
                        }
                  }
                  tintColor={
                    typeFilter === "sub-recipe"
                      ? Colors.light.warn
                      : Colors.light.tint
                  }
                  size={26}
                />
              </View>
              <Text className="mt-1 font-inter-bold text-[17px] text-ink">
                {t(
                  typeFilter === "dish"
                    ? "recipes.emptyTitle"
                    : "recipes.emptySubRecipesTitle",
                )}
              </Text>
              <Text className="text-center font-inter text-[14px] leading-[20px] text-muted">
                {t(
                  typeFilter === "dish"
                    ? "recipes.emptyBody"
                    : "recipes.addSubRecipeHint",
                )}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(
                  typeFilter === "dish"
                    ? "recipes.addRecipe"
                    : "recipes.addSubRecipe",
                )}
                onPress={() => openNewRecipe(typeFilter)}
                className="mt-2 min-h-12 items-center justify-center rounded-2xl bg-brand px-6 shadow-sm"
              >
                <Text className="font-inter-semibold text-[15px] text-white">
                  {t(
                    typeFilter === "dish"
                      ? "recipes.addRecipe"
                      : "recipes.addSubRecipe",
                  )}
                </Text>
              </Pressable>
            </View>
          ) : query.trim() ? (
            <View className="items-center gap-2 px-4 py-8">
              <Text className="text-center font-inter text-[14px] text-muted">
                {t("recipes.noResults")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("recipes.clearSearch")}
                onPress={() => setQuery("")}
                className="min-h-11 justify-center"
              >
                <Text className="font-inter-semibold text-[14px] text-brand">
                  {t("recipes.clearSearch")}
                </Text>
              </Pressable>
            </View>
          ) : null
        }
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}
        style={{ flex: 1, backgroundColor: Colors.light.background }}
      />
      <Modal
        visible={recipeToDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRecipeToDelete(null)}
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
              {t("recipes.deleteConfirmTitle")}
            </Text>
            <Text className="font-inter text-[14px] leading-5 text-muted">
              {recipeToDelete
                ? t(
                    recipeToDelete.recipe.isSubRecipe
                      ? "recipes.deleteSubRecipeConfirmMessage"
                      : "recipes.deleteDishConfirmMessage",
                    { name: recipeToDelete.recipe.name },
                  )
                : ""}
            </Text>
            <View className="mt-1 flex-row justify-end gap-3">
              <Pressable
                accessibilityRole="button"
                onPress={() => setRecipeToDelete(null)}
                className="min-h-12 items-center justify-center rounded-xl px-4"
              >
                <Text className="font-inter-semibold text-[14px] text-muted">
                  {t("recipes.cancelDelete")}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (recipeToDelete) {
                    const selectedRecipe = recipeToDelete;
                    setRecipeToDelete(null);
                    void removeRecipe(selectedRecipe);
                  }
                }}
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
