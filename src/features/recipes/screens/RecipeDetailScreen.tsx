import { Decimal } from "decimal.js";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { getLocales } from "expo-localization";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { SymbolView } from "expo-symbols";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { calculateChannelPricing } from "@core/costing/channelPricing";
import {
  calculateRecipeCost,
  InvalidPackagingOnSubRecipeError,
  InvalidSubRecipeError,
  MissingRecipeReferenceError,
  RecipeCycleError,
  type RecipeCostInput,
  type RecipeCostLine,
} from "@core/costing/costEngine";
import type { RecipeEdge } from "@core/costing/cycleCheck";
import {
  currencyAffixes,
  currencyFractionDigits,
  formatCurrency,
  formatDecimalInput,
  parseDecimal,
  toMinorUnits,
} from "@core/costing/money";
import {
  RECIPE_YIELD_UNITS,
  isConversionMissingError,
  isFamilyMismatchError,
  isUnitMismatchError,
  type BaseUnit,
  type ConversionUnit,
  type RecipeYieldUnit,
} from "@core/costing/units";
import { createDrizzleClient } from "@core/db/client";
import {
  buildRecipeCostSheetHtml,
  sharePdfFile,
  SharingUnavailableError,
} from "@features/backup";
import {
  getPriceChangeImpact,
  PriceChangeImpactSheet,
  type PriceChangeImpactReport,
} from "@features/impact";
import type { Ingredient } from "@features/ingredients";
import {
  PackagingPicker,
  PackagingRow,
  type PackagingItem,
  type RecipePackagingDraft,
} from "@features/packaging";
import { getAppSettings, type AppSettings, type SalesChannel } from "@features/settings";
import { Colors, HERO_GRADIENT, HERO_TOP } from "@shared/theme";
import { Button, TextField, useToast } from "@shared/ui";
import { RecipeCostSummary } from "../components/RecipeCostSummary";
import { RecipeItemPickerSheet } from "../components/RecipeItemPickerSheet";
import { RecipeItemRow } from "../components/RecipeItemRow";
import {
  persistRecipeImage,
  removeStoredRecipeImage,
} from "../data/recipeImages";
import {
  getRecipeEditorData,
  getRecipeWorkspace,
  saveRecipe,
  RecipeUnitChangeInUseError,
  type Recipe,
  type RecipeItemDraft,
} from "../data/recipeRepository";

const localeInfo = getLocales()[0];
const deviceLocale = localeInfo?.languageTag ?? "en-US";
const deviceCurrency = localeInfo?.currencyCode ?? "USD";

interface RecipeWorkspace {
  ingredients: Ingredient[];
  conversionsByIngredient: Map<
    string,
    { fromUnit: ConversionUnit; baseQuantity: string; baseUnit: BaseUnit }[]
  >;
  recipes: Recipe[];
  packagingItems: PackagingItem[];
  wastePct: string;
  settings: AppSettings;
  channels: SalesChannel[];
  channelPrices: { recipeId: string; channelId: string; priceMinor: number }[];
  unitSizes: { cupMl: string; tablespoonMl: string };
  recipeEdges: RecipeEdge[];
  recipeCostInputs: RecipeCostInput[];
}

interface FormErrors {
  name?: string;
  portions?: string;
  batchYield?: string;
  laborMinutes?: string;
  laborRate?: string;
  items?: string;
  channelPrices?: string;
}

function isUnitMismatch(error: unknown) {
  return isUnitMismatchError(error);
}

export default function RecipeDetailScreen() {
  const { id, type } = useLocalSearchParams<{ id: string; type?: string }>();
  const isNew = id === "new";
  const initialSubRecipe = isNew && type === "sub-recipe";
  const sqlite = useSQLiteContext();
  const database = useMemo(() => createDrizzleClient(sqlite), [sqlite]);
  const { t } = useTranslation();
  const { showSuccess } = useToast();
  const insets = useSafeAreaInsets();

  const [workspace, setWorkspace] = useState<RecipeWorkspace | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [name, setName] = useState("");
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [savedImageUri, setSavedImageUri] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] =
    useState<ImagePicker.ImagePickerAsset | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [isPickingPhoto, setIsPickingPhoto] = useState(false);
  const [isSubRecipe, setIsSubRecipe] = useState(initialSubRecipe);
  const [portions, setPortions] = useState("1");
  const [batchYieldQuantity, setBatchYieldQuantity] = useState("1");
  const [batchYieldUnit, setBatchYieldUnit] =
    useState<RecipeYieldUnit>("portion");
  const [channelPriceValues, setChannelPriceValues] = useState<
    Record<string, string>
  >({});
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([]);
  const [items, setItems] = useState<RecipeItemDraft[]>([]);
  const [packaging, setPackaging] = useState<RecipePackagingDraft[]>([]);
  const [notes, setNotes] = useState("");
  const [laborMinutes, setLaborMinutes] = useState("0");
  const [laborRate, setLaborRate] = useState("0");
  const [isMoreOptionsOpen, setIsMoreOptionsOpen] = useState(false);
  const [isItemPickerOpen, setIsItemPickerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<RecipeItemDraft>();
  const [isPackagingPickerOpen, setIsPackagingPickerOpen] = useState(false);
  const [editingPackaging, setEditingPackaging] =
    useState<RecipePackagingDraft>();
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState("");
  const [isLoadError, setIsLoadError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [isReady, setIsReady] = useState(false);
  const [impactReport, setImpactReport] =
    useState<PriceChangeImpactReport | null>(null);
  const locale = settings?.locale ?? deviceLocale;
  const currency = settings?.currencyCode ?? deviceCurrency;
  const fractionDigits = currencyFractionDigits(currency, locale);
  const priceAffixes = currencyAffixes(currency, locale);

  const loadData = useCallback(async () => {
    setFormError("");
    setIsLoadError(false);
    try {
      const currentSettings = await getAppSettings(database);
      setSettings(currentSettings);
      const currentFractionDigits = currencyFractionDigits(
        currentSettings.currencyCode,
        currentSettings.locale,
      );
      if (isNew) {
        const data = await getRecipeWorkspace(database);
        setWorkspace(data);
        setPackaging([]);
        setImageUri(null);
        setSavedImageUri(null);
        setPendingPhoto(null);
        const initialChannel =
          data.channels.find((channel) => channel.id === "dine-in") ??
          data.channels[0];
        setSelectedChannelIds(initialChannel ? [initialChannel.id] : []);
        setChannelPriceValues({});
      } else {
        const data = await getRecipeEditorData(
          database,
          id,
          currentFractionDigits,
        );
        if (!data) {
          setFormError(t("recipes.recipeLoadError"));
          setIsLoadError(true);
          return;
        }
        setWorkspace(data);
        setImageUri(data.recipe.imageUri);
        setSavedImageUri(data.recipe.imageUri);
        setPendingPhoto(null);
        const storedPrices =
          data.channelPrices.length > 0
            ? data.channelPrices
            : data.recipe.sellingPriceMinor === null
              ? []
              : [
                  {
                    channelId: "dine-in",
                    priceMinor: data.recipe.sellingPriceMinor,
                  },
                ];
        setSelectedChannelIds(storedPrices.map((price) => price.channelId));
        setChannelPriceValues(
          Object.fromEntries(
            storedPrices.map((price) => [
              price.channelId,
              new Decimal(price.priceMinor)
                .div(new Decimal(10).pow(currentFractionDigits))
                .toFixed(currentFractionDigits),
            ]),
          ),
        );
        setName(data.recipe.name);
        setIsSubRecipe(data.recipe.isSubRecipe);
        setPortions(String(data.recipe.portions));
        setBatchYieldQuantity(data.recipe.batchYieldQuantity);
        setBatchYieldUnit(data.recipe.batchYieldUnit);
        setItems(data.items);
        setPackaging(data.packaging);
        setNotes(data.recipe.notes ?? "");
        setLaborMinutes(data.recipe.laborMinutes);
        setLaborRate(
          new Decimal(data.recipe.laborRateMinor)
            .div(new Decimal(10).pow(currentFractionDigits))
            .toFixed(currentFractionDigits),
        );
      }
      setIsReady(true);
    } catch (loadError) {
      console.error("Unable to load recipe builder data.", loadError);
      setFormError(t("recipes.loadError"));
      setIsLoadError(true);
    }
  }, [database, id, isNew, t]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  const costPreview = useMemo(() => {
    if (!workspace || (items.length === 0 && packaging.length === 0)) {
      return { result: undefined, error: undefined };
    }
    try {
      const recipeInputs = new Map(
        workspace.recipeCostInputs.map((recipe) => [recipe.id, recipe]),
      );
      const costLines: RecipeCostLine[] = items.map((item) => {
        const base = {
          id: item.id,
          kind: item.kind,
          name: "",
          quantity: item.quantity,
          unit: item.unit,
        };
        if (item.kind === "ingredient") {
          const ingredient = workspace.ingredients.find(
            (candidate) => candidate.id === item.referenceId,
          );
          if (!ingredient) {
            return {
              ...base,
              kind: "ingredient",
              name: "",
              ingredient: undefined,
            };
          }
          return {
            ...base,
            kind: "ingredient",
            name: ingredient.name,
            ingredient: {
              id: ingredient.id,
              name: ingredient.name,
              purchaseUnit: ingredient.purchaseUnit,
              purchaseQuantity: ingredient.purchaseQuantity,
              purchasePriceMinor: ingredient.purchasePriceMinor,
              usableYieldPct: ingredient.usableYieldPct,
              conversions:
                workspace.conversionsByIngredient.get(ingredient.id) ?? [],
            },
          };
        }
        const child = recipeInputs.get(item.referenceId);
        return {
          ...base,
          kind: "recipe",
          name:
            workspace.recipes.find(
              (candidate) => candidate.id === item.referenceId,
            )?.name ?? "",
          detail: child,
        };
      });
      const packagingLines = packaging.map((line) => {
        const item = workspace.packagingItems.find(
          (candidate) => candidate.id === line.packagingId,
        );
        if (!item) {
          throw new MissingRecipeReferenceError();
        }
        return {
          ...line,
          name: item.name,
          packPriceMinor: item.packPriceMinor,
          piecesPerPack: item.piecesPerPack,
        };
      });

      const recipe: RecipeCostInput = {
        id: isNew ? "draft-recipe" : id,
        isSubRecipe,
        portions: Number(portions),
        batchYieldQuantity,
        batchYieldUnit,
        laborMinutes,
        laborRateMinor:
          toMinorUnits(
            parseDecimal(laborRate, locale) ?? new Decimal(0),
            fractionDigits,
          ) ?? 0,
        overheadMode: "none",
        overheadValue: "0",
        channelIds: workspace.channels.map((channel) => channel.id),
        items: costLines,
        packaging: packagingLines,
      };
      return {
        result: calculateRecipeCost(
          recipe,
          workspace.wastePct,
          fractionDigits,
          workspace.unitSizes,
        ),
        error: undefined,
      };
    } catch (costError) {
      if (isUnitMismatch(costError)) {
        if (isFamilyMismatchError(costError)) {
          return {
            result: undefined,
            error: t("recipes.familyMismatch", {
              unit: t(`units.${costError.toUnit}`),
            }),
          };
        }
        if (isConversionMissingError(costError)) {
          return {
            result: undefined,
            error: t("recipes.conversionMissing", {
              unit: t(`units.${costError.unit}`),
            }),
          };
        }
        return { result: undefined, error: t("recipes.unitMismatch") };
      }
      if (costError instanceof RecipeCycleError) {
        return { result: undefined, error: t("recipes.cycleError") };
      }
      if (costError instanceof InvalidSubRecipeError) {
        return { result: undefined, error: t("recipes.invalidSubRecipe") };
      }
      if (costError instanceof InvalidPackagingOnSubRecipeError) {
        return { result: undefined, error: t("packaging.subRecipeNotAllowed") };
      }
      if (costError instanceof MissingRecipeReferenceError) {
        return { result: undefined, error: t("recipes.missingItem") };
      }
      console.error("Unable to calculate recipe cost.", costError);
      return { result: undefined, error: t("recipes.costError") };
    }
  }, [
    batchYieldQuantity,
    batchYieldUnit,
    fractionDigits,
    id,
    isNew,
    isSubRecipe,
    items,
    locale,
    laborMinutes,
    laborRate,
    packaging,
    portions,
    t,
    workspace,
  ]);

  const previewChannel = selectedChannelIds
    .map((channelId) => ({
      channel: workspace?.channels.find((channel) => channel.id === channelId),
      price: parseDecimal(channelPriceValues[channelId] ?? "", locale),
    }))
    .find((entry) => entry.channel && entry.price?.gt(0));
  const previewPriceMinor = previewChannel?.price
    ? toMinorUnits(previewChannel.price, fractionDigits)
    : null;
  const profitPerPortion =
    !isSubRecipe &&
    costPreview.result &&
    previewChannel?.channel &&
    previewPriceMinor !== null &&
    settings
      ? calculateChannelPricing({
          costPerPortion: costPreview.result.foodCostPerPortion.plus(
            costPreview.result.packagingCostByChannel[
              previewChannel.channel.id
            ] ?? new Decimal(0),
          ),
          priceMinor: previewPriceMinor,
          fractionDigits,
          commissionPct: previewChannel.channel.commissionPct,
          paymentFeePct: previewChannel.channel.paymentFeePct,
          pricesIncludeTax: settings.pricesIncludeTax,
          taxPct: settings.taxPct,
          feesOnTaxIncludedPrice: settings.feesOnTaxIncludedPrice,
        }).profit
      : undefined;

  const openItemPicker = (item?: RecipeItemDraft) => {
    setEditingItem(item);
    setIsItemPickerOpen(true);
  };

  const addItemToDraft = (
    draft: Omit<RecipeItemDraft, "id"> & { id?: string },
  ) => {
    const existingIndex = draft.id
      ? items.findIndex((item) => item.id === draft.id)
      : -1;
    const updated =
      existingIndex >= 0
        ? items.map((item, index) =>
            index === existingIndex ? { ...item, ...draft, id: item.id } : item,
          )
        : [
            ...items,
            { ...draft, id: draft.id ?? `draft-${Date.now()}-${items.length}` },
          ];
    setItems(updated);
    setFormErrors((current) => ({ ...current, items: undefined }));
    setIsItemPickerOpen(false);
    setEditingItem(undefined);
  };

  const openPackagingPicker = (line?: RecipePackagingDraft) => {
    setEditingPackaging(line);
    setIsPackagingPickerOpen(true);
  };

  const addPackagingToDraft = (line: RecipePackagingDraft) => {
    setPackaging((current) => {
      const existingIndex = current.findIndex((entry) => entry.id === line.id);
      return existingIndex >= 0
        ? current.map((entry, index) =>
            index === existingIndex ? line : entry,
          )
        : [...current, line];
    });
    setIsPackagingPickerOpen(false);
    setEditingPackaging(undefined);
  };

  const toggleChannel = (channelId: string) => {
    const isSelected = selectedChannelIds.includes(channelId);
    setSelectedChannelIds((current) =>
      isSelected
        ? current.filter((id) => id !== channelId)
        : [...current, channelId],
    );
    setFormErrors((current) => ({ ...current, channelPrices: undefined }));
  };

  const pickDishPhoto = async () => {
    setPhotoError("");
    setIsPickingPhoto(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });
      if (!result.canceled) {
        const selectedPhoto = result.assets[0];
        if (!selectedPhoto) {
          throw new Error("The photo picker returned no image.");
        }
        setPendingPhoto(selectedPhoto);
        setImageUri(selectedPhoto.uri);
      }
    } catch (pickerError) {
      console.error("Unable to select recipe photo.", pickerError);
      setPhotoError(t("recipes.photoPickError"));
    } finally {
      setIsPickingPhoto(false);
    }
  };

  const validateAndSave = async () => {
    const errors: FormErrors = {};
    const parsedName = name.trim();
    const parsedPortions = parseDecimal(portions, locale);
    const parsedYield = parseDecimal(batchYieldQuantity, locale);
    const parsedLaborMinutes = parseDecimal(laborMinutes, locale);
    const parsedLaborRate = parseDecimal(laborRate, locale);
    const channelPriceDrafts: { channelId: string; priceMinor: number }[] = [];

    if (!parsedName) {
      errors.name = t("recipes.nameRequired");
    }
    if (
      !isSubRecipe &&
      (!parsedPortions ||
        !parsedPortions.isInteger() ||
        parsedPortions.lt(1) ||
        !Number.isSafeInteger(parsedPortions.toNumber()))
    ) {
      errors.portions = t("recipes.portionsRequired");
    }
    if (isSubRecipe && (!parsedYield || parsedYield.lte(0))) {
      errors.batchYield = t("recipes.yieldRequired");
    }
    if (!isSubRecipe && selectedChannelIds.length === 0) {
      errors.channelPrices = t("recipes.channelRequired");
    }
    if (!isSubRecipe) {
      for (const channelId of selectedChannelIds) {
        const price = parseDecimal(channelPriceValues[channelId] ?? "", locale);
        const priceMinor = price?.gt(0)
          ? toMinorUnits(price, fractionDigits)
          : null;
        if (priceMinor === null) {
          errors.channelPrices = price?.gt(0)
            ? t("recipes.pricePrecision", { digits: fractionDigits, currency })
            : t("recipes.channelPriceRequired");
          break;
        }
        channelPriceDrafts.push({ channelId, priceMinor });
      }
    }
    if (!parsedLaborMinutes || parsedLaborMinutes.lt(0)) {
      errors.laborMinutes = t("recipes.advancedNumberError");
    }
    if (
      !parsedLaborRate ||
      parsedLaborRate.lt(0) ||
      toMinorUnits(parsedLaborRate, fractionDigits) === null
    ) {
      errors.laborRate = t("recipes.advancedNumberError");
    }
    if (items.some((item) => !parseDecimal(item.quantity, locale)?.gt(0))) {
      errors.items = t("recipes.itemRequired");
    }
    if (
      packaging.some(
        (line) =>
          !parseDecimal(line.quantityPerPortion, locale)?.gt(0) ||
          (line.appliesTo === "selected" && line.channelIds.length === 0),
      )
    ) {
      errors.items = t("packaging.lineRequired");
    }
    if (isSubRecipe && packaging.length > 0) {
      setFormError(t("packaging.removeBeforeSubRecipe"));
      return;
    }

    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const storedRecipe = workspace?.recipes.find((recipe) => recipe.id === id);
    const isExistingSubRecipe =
      !isNew && isSubRecipe && storedRecipe?.isSubRecipe === true;
    let previousSubRecipeCost: Decimal | undefined;
    if (isExistingSubRecipe) {
      const previousSubRecipeInput = workspace?.recipeCostInputs.find(
        (recipe) => recipe.id === id,
      );
      if (!workspace || !previousSubRecipeInput) {
        setFormError(t("recipes.recipeLoadError"));
        return;
      }
      try {
        previousSubRecipeCost = calculateRecipeCost(
          previousSubRecipeInput,
          workspace.wastePct,
          fractionDigits,
          workspace.unitSizes,
        ).foodCostPerYieldUnit;
      } catch (costError) {
        if (isUnitMismatchError(costError)) {
          previousSubRecipeCost = undefined;
        } else {
        console.error(
          "Unable to calculate the existing sub-recipe cost.",
          costError,
        );
        setFormError(t("recipes.costError"));
        return;
        }
      }
    }

    setIsSaving(true);
    setFormError("");
    setIsLoadError(false);
    setPhotoError("");
    let newlyPersistedImageUri: string | null = null;
    let imageUriToSave = imageUri;
    if (pendingPhoto) {
      try {
        newlyPersistedImageUri = await persistRecipeImage(
          pendingPhoto.uri,
          pendingPhoto.file,
        );
        imageUriToSave = newlyPersistedImageUri;
      } catch (imageError) {
        console.error("Unable to save selected recipe photo.", imageError);
        setPhotoError(t("recipes.photoSaveError"));
        setIsSaving(false);
        return;
      }
    }
    const previousImageUri = savedImageUri;
    try {
      const savedRecipeId = await saveRecipe(database, {
        id: isNew ? undefined : id,
        name: parsedName,
        portions: isSubRecipe ? 1 : (parsedPortions?.toNumber() ?? 1),
        batchYieldQuantity: isSubRecipe
          ? (parsedYield?.toString() ?? "1")
          : portions,
        batchYieldUnit: isSubRecipe ? batchYieldUnit : "portion",
        isSubRecipe,
        sellingPriceMinor:
          channelPriceDrafts.find((price) => price.channelId === "dine-in")
            ?.priceMinor ??
          channelPriceDrafts[0]?.priceMinor ??
          null,
        notes: notes.trim(),
        laborMinutes: parsedLaborMinutes?.toString() ?? "0",
        laborRateMinor:
          toMinorUnits(parsedLaborRate ?? new Decimal(0), fractionDigits) ?? 0,
        overheadMode: "none",
        overheadValue: "0",
        imageUri: imageUriToSave,
        channelPrices: channelPriceDrafts,
        items: items.map((item) => ({
          ...item,
          quantity:
            parseDecimal(item.quantity, locale)?.toString() ?? item.quantity,
        })),
        packaging: packaging.map((line) => ({
          ...line,
          quantityPerPortion:
            parseDecimal(line.quantityPerPortion, locale)?.toString() ??
            line.quantityPerPortion,
        })),
      });
      newlyPersistedImageUri = null;
      setSavedImageUri(imageUriToSave);
      setImageUri(imageUriToSave);
      setPendingPhoto(null);
      if (previousImageUri && previousImageUri !== imageUriToSave) {
        try {
          await removeStoredRecipeImage(previousImageUri);
        } catch (cleanupError) {
          console.error(
            "Unable to remove the previous recipe photo.",
            cleanupError,
          );
        }
      }
      if (previousSubRecipeCost) {
        try {
          const updatedSubRecipe = await getRecipeEditorData(
            database,
            savedRecipeId,
            fractionDigits,
          );
          if (!updatedSubRecipe) {
            throw new Error("The saved sub-recipe could not be reloaded.");
          }
          if (
            previousSubRecipeCost &&
            updatedSubRecipe.cost &&
            !previousSubRecipeCost.eq(updatedSubRecipe.cost.foodCostPerYieldUnit)
          ) {
            const report = await getPriceChangeImpact(database, {
              type: "recipe",
              id: savedRecipeId,
            });
            if (report.dishes.length > 0) {
              setImpactReport(report);
              return;
            }
          }
        } catch (impactError) {
          console.error(
            "Unable to calculate sub-recipe price-change impact.",
            impactError,
          );
          setFormError(t("impact.savedButImpactError"));
          return;
        }
      }
      showSuccess(t("recipes.saved"));
      router.back();
    } catch (saveError) {
      console.error("Unable to save recipe.", saveError);
      if (newlyPersistedImageUri) {
        try {
          await removeStoredRecipeImage(newlyPersistedImageUri);
        } catch (cleanupError) {
          console.error(
            "Unable to remove an unsaved recipe photo.",
            cleanupError,
          );
        }
      }
      if (saveError instanceof RecipeCycleError) {
        setFormError(t("recipes.cycleError"));
      } else if (saveError instanceof MissingRecipeReferenceError) {
        setFormError(t("recipes.missingItem"));
      } else if (saveError instanceof InvalidSubRecipeError) {
        setFormError(t("recipes.invalidSubRecipe"));
      } else if (saveError instanceof InvalidPackagingOnSubRecipeError) {
        setFormError(t("packaging.subRecipeNotAllowed"));
      } else if (saveError instanceof RecipeUnitChangeInUseError) {
        setFormError(
          t("recipes.yieldUnitChangeBlocked", {
            count: saveError.affectedCount,
          }),
        );
      } else {
        setFormError(t("recipes.saveError"));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const resolveItemName = (item: RecipeItemDraft) => {
    if (!workspace) {
      return "";
    }
    if (item.kind === "ingredient") {
      return (
        workspace.ingredients.find(
          (candidate) => candidate.id === item.referenceId,
        )?.name ?? t("recipes.missingItemName")
      );
    }
    return (
      workspace.recipes.find((candidate) => candidate.id === item.referenceId)
        ?.name ?? t("recipes.missingItemName")
    );
  };

  const removeDraftItem = (item: RecipeItemDraft) => {
    setItems((current) => current.filter((entry) => entry.id !== item.id));
  };

  const exportCostSheet = async () => {
    setIsExportingPdf(true);
    setPdfError("");
    try {
      const data = await getRecipeEditorData(database, id, fractionDigits);
      if (!data || data.recipe.isSubRecipe || !data.cost) {
        throw new Error("A saved dish is required to export a cost sheet.");
      }
      const cost = data.cost;

      const channelRows = data.channelPrices.flatMap((price) => {
        const channel = data.channels.find(
          (candidate) => candidate.id === price.channelId,
        );
        if (!channel) {
          return [];
        }
        const channelCost = cost.foodCostPerPortion.plus(
          cost.packagingCostByChannel[price.channelId] ?? new Decimal(0),
        );
        const pricing = calculateChannelPricing({
          costPerPortion: channelCost,
          priceMinor: price.priceMinor,
          fractionDigits,
          commissionPct: channel.commissionPct,
          paymentFeePct: channel.paymentFeePct,
          pricesIncludeTax: data.settings.pricesIncludeTax,
          taxPct: data.settings.taxPct,
          feesOnTaxIncludedPrice: data.settings.feesOnTaxIncludedPrice,
        });
        return [
          {
            name: channel.name,
            price: formatCurrency(pricing.grossPrice, currency, locale),
            cost: formatCurrency(channelCost, currency, locale),
            fees: formatCurrency(pricing.fees, currency, locale),
            profit: formatCurrency(pricing.profit, currency, locale),
            margin: `${new Intl.NumberFormat(locale, {
              maximumFractionDigits: 1,
            }).format(pricing.marginPct.toNumber())}%`,
          },
        ];
      });
      const defaultChannelId =
        data.channels.find((channel) => channel.id === "dine-in")?.id ??
        data.channels[0]?.id;
      const defaultPackagingCost = defaultChannelId
        ? (cost.packagingCostByChannel[defaultChannelId] ?? new Decimal(0))
        : new Decimal(0);
      const packagingBreakdown = data.channels.flatMap((channel) =>
        (cost.packagingBreakdownByChannel[channel.id] ?? []).map(
          (line) => ({
            name: line.name,
            quantity: line.quantityPerPortion,
            channel: channel.name,
            cost: formatCurrency(line.costPerPortion, currency, locale),
          }),
        ),
      );

      const html = buildRecipeCostSheetHtml({
        locale,
        recipeName: data.recipe.name,
        generatedAt: new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date()),
        portions: t("pricing.portionCount", { count: data.recipe.portions }),
        batchCost: formatCurrency(cost.batchFoodCost, currency, locale),
        foodCostPerPlate: formatCurrency(
          cost.foodCostPerPortion,
          currency,
          locale,
        ),
        packagingCostPerPlate: formatCurrency(
          defaultPackagingCost,
          currency,
          locale,
        ),
        costPerPlate: formatCurrency(
          cost.foodCostPerPortion.plus(defaultPackagingCost),
          currency,
          locale,
        ),
        breakdown: cost.breakdown.map((line) => ({
          name: line.name,
          quantity: line.quantity,
          unit: t(`units.${line.unit}`),
          cost: formatCurrency(line.costPerPortion, currency, locale),
        })),
        packagingBreakdown,
        channels: channelRows,
        labels: {
          generated: t("pricing.generatedAt"),
          portions: t("recipes.portions"),
          batchCost: t("recipes.costPerBatch"),
          costPerPlate: t("recipes.costPerPortion"),
          foodCost: t("packaging.foodCost"),
          packagingCost: t("packaging.packagingCostPerPortion"),
          packagingBreakdown: t("packaging.packagingBlock"),
          appliesTo: t("packaging.appliesTo"),
          costBreakdown: t("pricing.costBreakdown"),
          item: t("pricing.item"),
          quantity: t("pricing.quantity"),
          cost: t("pricing.cost"),
          salesChannels: t("pricing.salesChannels"),
          channel: t("pricing.channel"),
          price: t("pricing.price"),
          channelCost: t("pricing.channelCost"),
          fees: t("pricing.fees"),
          profit: t("pricing.profitPerPlate"),
          margin: t("pricing.margin"),
        },
      });
      await sharePdfFile(html, t("pricing.pdfShareTitle"));
    } catch (error) {
      console.error("Unable to create or share recipe cost sheet.", error);
      setPdfError(
        error instanceof SharingUnavailableError
          ? t("pricing.pdfShareError")
          : t("pricing.pdfError"),
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const selectedRecipeEdges = useMemo<RecipeEdge[]>(
    () => [
      ...(workspace?.recipeEdges.filter((edge) => edge.recipeId !== id) ?? []),
      ...items
        .filter((item) => item.kind === "recipe")
        .map((item) => ({
          recipeId: isNew ? "draft-recipe" : id,
          childRecipeId: item.referenceId,
        })),
    ],
    [id, isNew, items, workspace],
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
        <View className="flex-row items-center gap-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("recipes.close")}
            onPress={() => router.back()}
            className="h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/15"
          >
            <SymbolView
              name={{
                ios: "chevron.left",
                android: "arrow_back",
                web: "arrow_back",
              }}
              tintColor="#FFFFFF"
              size={22}
            />
          </Pressable>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            className="min-w-0 flex-1 font-inter-extrabold text-[20px] leading-[26px] text-white"
          >
            {isNew ? t("recipes.newRecipe") : t("recipes.editRecipe")}
          </Text>
        </View>

        <View className="mt-3 flex-row rounded-2xl border border-white/30 bg-white/15 p-1">
          {(["dish", "sub-recipe"] as const).map((recipeType) => {
            const selected = isSubRecipe === (recipeType === "sub-recipe");
            const label = t(
              recipeType === "dish"
                ? "recipes.dishType"
                : "recipes.subRecipeType",
            );
            return (
              <Pressable
                key={recipeType}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={label}
                onPress={() => {
                  const nextIsSubRecipe = recipeType === "sub-recipe";
                  if (nextIsSubRecipe && packaging.length > 0) {
                    setFormError(t("packaging.removeBeforeSubRecipe"));
                    return;
                  }
                  setIsSubRecipe(nextIsSubRecipe);
                  setFormError("");
                  if (nextIsSubRecipe) {
                    setBatchYieldQuantity(portions);
                    setBatchYieldUnit("portion");
                  }
                }}
                className={`min-h-11 flex-1 items-center justify-center rounded-xl px-3 ${
                  selected ? "bg-surface" : ""
                }`}
              >
                <Text
                  className={`font-inter-semibold text-[14px] ${
                    selected ? "text-brand" : "text-white"
                  }`}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </LinearGradient>

      <ScrollView
        className="flex-1 bg-bg"
        contentContainerStyle={{
          gap: 14,
          paddingHorizontal: 16,
          paddingTop: 14,
          paddingBottom: 28,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {formError && isLoadError ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("recipes.retry")}
            onPress={() => void loadData()}
            className="min-h-12 justify-center"
          >
            <Text
              accessibilityRole="alert"
              className="font-inter text-base text-bad"
            >
              {formError} {t("recipes.retry")}
            </Text>
          </Pressable>
        ) : formError ? (
          <Text
            accessibilityRole="alert"
            className="font-inter text-base text-bad"
          >
            {formError}
          </Text>
        ) : null}
        <View className="rounded-3xl border border-line bg-surface p-4 shadow-sm">
          <View className="gap-3">
            <View className="gap-1">
              <Text className="text-lg font-inter-bold text-ink">
                {t("recipes.name")}
              </Text>
              <Text className="font-inter text-[13px] leading-[18px] text-muted">
                {t("recipes.nameHint")}
              </Text>
            </View>
            <View className="rounded-2xl border border-line bg-bg p-3">
              <TextField
                label={t("recipes.name")}
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  setFormErrors((current) => ({ ...current, name: undefined }));
                }}
                error={formErrors.name}
              />
            </View>
          </View>
        </View>
        {!isSubRecipe ? (
          <View className="gap-3 rounded-3xl border border-line bg-surface p-4 shadow-sm">
            <View className="flex-row items-start justify-between gap-3">
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-lg font-inter-bold text-ink">
                  {t("recipes.photo")}
                </Text>
                <Text className="font-inter text-[13px] leading-[18px] text-muted">
                  {t("recipes.photoHint")}
                </Text>
              </View>
              <View className="shrink-0 rounded-full bg-brandSoft px-3 py-1.5">
                <Text className="font-inter-semibold text-[12px] text-brand">
                  {t("recipes.photoCount", { count: imageUri ? 1 : 0 })}
                </Text>
              </View>
            </View>
            {imageUri ? (
              <Image
                accessibilityLabel={t("recipes.photo")}
                source={{ uri: imageUri }}
                resizeMode="cover"
                className="h-48 w-full rounded-2xl"
              />
            ) : (
              <View className="h-48 items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-bg">
                <SymbolView
                  name={{ ios: "photo", android: "image", web: "image" }}
                  tintColor={Colors.light.tabIconDefault}
                  size={28}
                />
                <Text className="font-inter text-sm text-muted">
                  {t("recipes.photo")}
                </Text>
              </View>
            )}
            <View className="flex-row gap-2">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(
                  imageUri ? "recipes.changePhoto" : "recipes.addPhoto",
                )}
                disabled={!isReady || isPickingPhoto || isSaving}
                onPress={() => void pickDishPhoto()}
                className={`min-h-12 flex-1 items-center justify-center rounded-2xl border border-line bg-brandSoft px-3 ${
                  isPickingPhoto ? "opacity-50" : ""
                }`}
              >
                <Text className="text-base font-inter-semibold text-brand">
                  {t(imageUri ? "recipes.changePhoto" : "recipes.addPhoto")}
                </Text>
              </Pressable>
              {imageUri ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("recipes.removePhoto")}
                  disabled={isSaving}
                  onPress={() => {
                    setImageUri(null);
                    setPendingPhoto(null);
                    setPhotoError("");
                  }}
                  className="min-h-12 flex-1 items-center justify-center rounded-2xl border border-line bg-badSoft px-3"
                >
                  <Text className="text-base font-inter-semibold text-bad">
                    {t("recipes.removePhoto")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            {photoError ? (
              <Text
                accessibilityRole="alert"
                className="font-inter text-sm text-bad"
              >
                {photoError}
              </Text>
            ) : null}
          </View>
        ) : null}
        {isSubRecipe ? (
          <View className="gap-4 rounded-3xl border border-line bg-surface p-4 shadow-sm">
            <View className="flex-row items-start justify-between gap-3">
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-lg font-inter-bold text-ink">
                  {t("recipes.batchYield")}
                </Text>
                <Text className="font-inter text-[13px] leading-[18px] text-muted">
                  {t("recipes.batchYieldHint")}
                </Text>
              </View>
            </View>
            <View className="gap-3 rounded-2xl border border-line bg-bg p-3">
              <TextField
                label={t("recipes.batchYield")}
                value={batchYieldQuantity}
                onChangeText={(value) => {
                  setBatchYieldQuantity(value);
                  setFormErrors((current) => ({
                    ...current,
                    batchYield: undefined,
                  }));
                }}
                onBlur={() =>
                  setBatchYieldQuantity(
                    formatDecimalInput(batchYieldQuantity, locale),
                  )
                }
                keyboardType="decimal-pad"
                suffix={t(`units.${batchYieldUnit}`)}
                error={formErrors.batchYield}
              />
              <Text className="text-[13px] font-inter-semibold text-ink">
                {t("recipes.yieldUnit")}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-2"
              >
                {RECIPE_YIELD_UNITS.map((yieldUnit) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: batchYieldUnit === yieldUnit,
                    }}
                    accessibilityLabel={t("recipes.selectYieldUnit", {
                      unit: t(`units.${yieldUnit}`),
                    })}
                    onPress={() => setBatchYieldUnit(yieldUnit)}
                    key={yieldUnit}
                    className={`min-h-12 min-w-12 items-center justify-center rounded-full border px-4 ${
                      batchYieldUnit === yieldUnit
                        ? "border-brand bg-brand"
                        : "border-line bg-bg"
                    }`}
                  >
                    <Text
                      className={`font-inter-semibold text-[13px] ${
                        batchYieldUnit === yieldUnit ? "text-white" : "text-ink"
                      }`}
                    >
                      {t(`units.${yieldUnit}`)}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </View>
        ) : (
          <View className="rounded-3xl border border-line bg-surface p-4 shadow-sm">
            <View className="gap-3">
              <View className="gap-1">
                <Text className="text-lg font-inter-bold text-ink">
                  {t("recipes.portions")}
                </Text>
                <Text className="font-inter text-[13px] leading-[18px] text-muted">
                  {t("recipes.portionsHint")}
                </Text>
              </View>
              <View className="rounded-2xl border border-line bg-bg p-3">
                <TextField
                  label={t("recipes.portions")}
                  value={portions}
                  onChangeText={(value) => {
                    setPortions(value);
                    setFormErrors((current) => ({
                      ...current,
                      portions: undefined,
                    }));
                  }}
                  onBlur={() =>
                    setPortions(formatDecimalInput(portions, locale))
                  }
                  keyboardType="decimal-pad"
                  error={formErrors.portions}
                />
              </View>
            </View>
          </View>
        )}

        {!isSubRecipe ? (
          <View className="gap-3 rounded-3xl border border-line bg-surface p-4 shadow-sm">
            <View className="flex-row items-start justify-between gap-3">
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-lg font-inter-bold text-ink">
                  {t("recipes.salesChannels")}
                </Text>
                <Text className="font-inter text-[13px] leading-[18px] text-muted">
                  {t("recipes.salesChannelHint")}
                </Text>
              </View>
              <View className="shrink-0 rounded-full bg-brandSoft px-3 py-1.5">
                <Text className="font-inter-semibold text-[12px] text-brand">
                  {t("recipes.selectedChannelCount", {
                    count: selectedChannelIds.length,
                  })}
                </Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2"
            >
              {workspace?.channels.map((channel) => {
                const isSelected = selectedChannelIds.includes(channel.id);
                return (
                  <Pressable
                    key={channel.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={t("recipes.selectSalesChannel", {
                      name: channel.name,
                    })}
                    onPress={() => toggleChannel(channel.id)}
                    className={`min-h-11 items-center justify-center rounded-full border px-4 ${
                      isSelected
                        ? "border-brand bg-brand"
                        : "border-line bg-bg"
                    }`}
                  >
                    <View className="flex-row items-center gap-2">
                      {isSelected ? (
                        <View className="h-4 w-4 items-center justify-center rounded-full bg-white">
                          <Text className="text-[11px] leading-none text-brand">
                            ✓
                          </Text>
                        </View>
                      ) : null}
                      <Text
                        className={`font-inter-semibold text-[14px] ${
                          isSelected ? "text-white" : "text-ink"
                        }`}
                      >
                        {channel.name}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            {selectedChannelIds.length > 0 ? (
              <View className="gap-3">
                {workspace?.channels
                  .filter((channel) => selectedChannelIds.includes(channel.id))
                  .map((channel) => (
                    <View
                      key={channel.id}
                      className="gap-3 rounded-2xl border border-line bg-bg p-3"
                    >
                      <View className="flex-row items-start justify-between gap-3">
                        <View className="min-w-0 flex-1 gap-1">
                          <Text className="text-base font-inter-semibold text-ink">
                            {channel.name}
                          </Text>
                          <Text className="font-inter text-[12px] leading-[17px] text-muted">
                            {t("recipes.channelFeesSummary", {
                              commission: channel.commissionPct,
                              payment: channel.paymentFeePct,
                            })}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("recipes.selectSalesChannel", {
                            name: channel.name,
                          })}
                          onPress={() => toggleChannel(channel.id)}
                          className="h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface"
                        >
                          <Text className="text-[17px] leading-[20px] font-inter-bold text-bad">
                            ×
                          </Text>
                        </Pressable>
                      </View>
                      <TextField
                        label={t("recipes.channelPrice", {
                          name: channel.name,
                        })}
                        value={channelPriceValues[channel.id] ?? ""}
                        onChangeText={(value) => {
                          setChannelPriceValues((current) => ({
                            ...current,
                            [channel.id]: value,
                          }));
                          setFormErrors((current) => ({
                            ...current,
                            channelPrices: undefined,
                          }));
                        }}
                        onBlur={() =>
                          setChannelPriceValues((current) => ({
                            ...current,
                            [channel.id]: formatDecimalInput(
                              current[channel.id] ?? "",
                              locale,
                            ),
                          }))
                        }
                        keyboardType="decimal-pad"
                        prefix={priceAffixes.prefix}
                        suffix={priceAffixes.suffix}
                      />
                    </View>
                  ))}
              </View>
            ) : (
              <View className="items-center rounded-2xl border border-dashed border-line bg-bg px-4 py-5">
                <Text className="text-center font-inter text-[13px] leading-[18px] text-muted">
                  {t("recipes.channelRequired")}
                </Text>
              </View>
            )}
            {formErrors.channelPrices ? (
              <Text
                accessibilityRole="alert"
                className="font-inter text-sm text-bad"
              >
                {formErrors.channelPrices}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View className="gap-3 rounded-3xl border border-line bg-surface p-4 shadow-sm">
          <View className="flex-row items-start justify-between gap-3">
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-lg font-inter-bold text-ink">
                {t("recipes.items")}
              </Text>
              <Text className="font-inter text-[13px] leading-[18px] text-muted">
                {t("recipes.itemsHint")}
              </Text>
            </View>
            <View className="shrink-0 rounded-full bg-brandSoft px-3 py-1.5">
              <Text className="font-inter-semibold text-[12px] text-brand">
                {t("recipes.itemCount", { count: items.length })}
              </Text>
            </View>
          </View>
          <View className="flex-row justify-end">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("recipes.addItem")}
              disabled={!workspace}
              onPress={() => openItemPicker()}
              className={`min-h-11 items-center justify-center rounded-full border border-line bg-brandSoft px-4 ${
                workspace ? "" : "opacity-50"
              }`}
            >
              <Text className="text-base font-inter-semibold text-brand">
                {t("recipes.addItem")}
              </Text>
            </Pressable>
          </View>
          {items.length > 0 ? (
            items.map((item) => {
              const line = costPreview.result?.breakdown.find(
                (breakdown) => breakdown.id === item.id,
              );
              return (
                <RecipeItemRow
                  item={item}
                  name={resolveItemName(item)}
                  lineCost={line?.costPerPortion}
                  ingredientCalculation={line?.ingredientCalculation}
                  subRecipeCalculation={line?.subRecipeCalculation}
                  isSubRecipe={isSubRecipe}
                  currency={currency}
                  locale={locale}
                  key={item.id}
                  onPress={() => openItemPicker(item)}
                  onRemove={() => removeDraftItem(item)}
                />
              );
            })
          ) : (
            <View className="items-center rounded-2xl border border-dashed border-line bg-bg px-4 py-5">
              <Text className="text-center font-inter text-[13px] leading-[18px] text-muted">
                {t("recipes.noItems")}
              </Text>
            </View>
          )}
          {formErrors.items ? (
            <Text
              accessibilityRole="alert"
              className="font-inter text-sm text-bad"
            >
              {formErrors.items}
            </Text>
          ) : null}
        </View>
        {!isSubRecipe ? (
          <View className="gap-3 rounded-3xl border border-line bg-surface p-4 shadow-sm">
            <View className="flex-row items-start justify-between gap-3">
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-lg font-inter-bold text-ink">
                  {t("packaging.sectionTitle")}
                </Text>
                <Text className="font-inter text-[13px] leading-[18px] text-muted">
                  {t("packaging.packagingHint")}
                </Text>
              </View>
              <View className="shrink-0 rounded-full bg-brandSoft px-3 py-1.5">
                <Text className="font-inter-semibold text-[12px] text-brand">
                  {t("packaging.lineCount", { count: packaging.length })}
                </Text>
              </View>
            </View>
            <View className="flex-row justify-end">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("packaging.addLine")}
                disabled={!workspace}
                onPress={() => openPackagingPicker()}
                className={`min-h-11 items-center justify-center rounded-full border border-line bg-brandSoft px-4 ${
                  workspace ? "" : "opacity-50"
                }`}
              >
                <Text className="text-base font-inter-semibold text-brand">
                  {t("packaging.addLine")}
                </Text>
              </Pressable>
            </View>
            {packaging.length > 0 ? (
              packaging.map((line) => (
                <PackagingRow
                  item={line}
                  packaging={workspace?.packagingItems.find(
                    (candidate) => candidate.id === line.packagingId,
                  )}
                  channels={workspace?.channels ?? []}
                  currency={currency}
                  locale={locale}
                  key={line.id}
                  onPress={() => openPackagingPicker(line)}
                  onRemove={() =>
                    setPackaging((current) =>
                      current.filter((entry) => entry.id !== line.id),
                    )
                  }
                />
              ))
            ) : (
              <View className="items-center rounded-2xl border border-dashed border-line bg-bg px-4 py-5">
                <Text className="text-center font-inter text-[13px] leading-[18px] text-muted">
                  {t("packaging.noLines")}
                </Text>
              </View>
            )}
            <Text className="font-inter text-sm leading-5 text-muted">
              {t("packaging.wasteHelp")}
            </Text>
            {formErrors.items ? (
              <Text
                accessibilityRole="alert"
                className="font-inter text-sm text-bad"
              >
                {formErrors.items}
              </Text>
            ) : null}
          </View>
        ) : null}
        <RecipeCostSummary
          batchFoodCost={costPreview.result?.batchFoodCost}
          foodCostPerUnit={
            costPreview.result
              ? isSubRecipe
                ? costPreview.result.foodCostPerYieldUnit
                : costPreview.result.foodCostPerPortion
              : undefined
          }
          packagingCostPerUnit={
            !isSubRecipe && costPreview.result
              ? (costPreview.result.packagingCostByChannel[
                  previewChannel?.channel?.id ??
                    workspace?.channels.find(
                      (channel) => channel.id === "dine-in",
                    )?.id ??
                    ""
                ] ?? new Decimal(0))
              : undefined
          }
          totalCostPerUnit={
            !isSubRecipe && costPreview.result
              ? costPreview.result.foodCostPerPortion.plus(
                  costPreview.result.packagingCostByChannel[
                    previewChannel?.channel?.id ??
                      workspace?.channels.find(
                        (channel) => channel.id === "dine-in",
                      )?.id ??
                      ""
                  ] ?? new Decimal(0),
                )
              : undefined
          }
          profitPerPortion={profitPerPortion}
          profitChannelName={previewChannel?.channel?.name}
          recipeId={!isNew && !isSubRecipe ? id : undefined}
          isExportingPdf={isExportingPdf}
          pdfError={pdfError}
          onExportPdf={() => void exportCostSheet()}
          isSubRecipe={isSubRecipe}
          batchYieldQuantity={batchYieldQuantity}
          batchYieldUnit={batchYieldUnit}
          unitSystem={workspace?.settings.unitSystem ?? "metric"}
          error={costPreview.error}
          notice={
            costPreview.result && !isSubRecipe && previewPriceMinor === null
              ? t("recipes.noPriceYet")
              : undefined
          }
          currency={currency}
          locale={locale}
        />
        <View className="rounded-3xl border border-line bg-surface px-4 py-2 shadow-sm">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isMoreOptionsOpen }}
            accessibilityLabel={t("recipes.moreOptions")}
            onPress={() => setIsMoreOptionsOpen((open) => !open)}
            className="min-h-12 flex-row items-center justify-between"
          >
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="text-lg font-inter-bold text-ink">
                {t("recipes.moreOptions")}
              </Text>
              <Text className="font-inter text-[12px] text-muted">
                {t("recipes.moreOptionsHint")}
              </Text>
            </View>
            <SymbolView
              name={
                isMoreOptionsOpen
                  ? {
                      ios: "chevron.up",
                      android: "expand_less",
                      web: "expand_less",
                    }
                  : {
                      ios: "chevron.down",
                      android: "expand_more",
                      web: "expand_more",
                    }
              }
              tintColor={Colors.light.text}
              size={22}
            />
          </Pressable>
          {isMoreOptionsOpen ? (
            <View className="gap-4 pb-2 pt-3">
              <View className="gap-3 rounded-2xl border border-line bg-bg p-3">
                <TextField
                  label={t("recipes.laborMinutes")}
                  value={laborMinutes}
                  onChangeText={(value) => {
                    setLaborMinutes(value);
                    setFormErrors((current) => ({
                      ...current,
                      laborMinutes: undefined,
                    }));
                  }}
                  onBlur={() =>
                    setLaborMinutes(formatDecimalInput(laborMinutes, locale))
                  }
                  keyboardType="decimal-pad"
                  error={formErrors.laborMinutes}
                />
                <TextField
                  label={t("recipes.hourlyRate")}
                  value={laborRate}
                  onChangeText={(value) => {
                    setLaborRate(value);
                    setFormErrors((current) => ({
                      ...current,
                      laborRate: undefined,
                    }));
                  }}
                  onBlur={() =>
                    setLaborRate(formatDecimalInput(laborRate, locale))
                  }
                  keyboardType="decimal-pad"
                  prefix={priceAffixes.prefix}
                  suffix={priceAffixes.suffix}
                  error={formErrors.laborRate}
                />
              </View>
              <View className="gap-2 rounded-2xl border border-line bg-bg p-3">
                <Text className="text-sm font-inter-semibold text-ink">
                  {t("recipes.notes")}
                </Text>
                <TextInput
                  accessibilityLabel={t("recipes.notes")}
                  value={notes}
                  onChangeText={setNotes}
                  multiline
                  textAlignVertical="top"
                  className="min-h-24 rounded-xl border border-line bg-surface px-3 py-3 font-inter text-base text-ink"
                />
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View
        className="border-t border-line bg-bg px-4 pt-3"
        style={{ paddingBottom: Math.max(12, insets.bottom) }}
      >
        <Button
          label={isNew ? t("recipes.saveRecipe") : t("recipes.saveChanges")}
          onPress={() => void validateAndSave()}
          disabled={!isReady || isSaving}
        />
      </View>

      {workspace && isItemPickerOpen ? (
        <RecipeItemPickerSheet
          visible={isItemPickerOpen}
          onClose={() => {
            setIsItemPickerOpen(false);
            setEditingItem(undefined);
          }}
          onAdd={addItemToDraft}
          ingredients={workspace.ingredients}
          conversionsByIngredient={workspace.conversionsByIngredient}
          recipes={workspace.recipes}
          recipeEdges={selectedRecipeEdges}
          currentRecipeId={isNew ? undefined : id}
          initialItem={editingItem}
          draftItems={items}
          locale={locale}
          unitSystem={workspace.settings.unitSystem}
          unitSizes={workspace.unitSizes}
        />
      ) : null}
      {workspace && isPackagingPickerOpen ? (
        <PackagingPicker
          visible={isPackagingPickerOpen}
          items={workspace.packagingItems}
          channels={workspace.channels}
          currency={currency}
          locale={locale}
          initialLine={editingPackaging}
          onClose={() => {
            setIsPackagingPickerOpen(false);
            setEditingPackaging(undefined);
          }}
          onAdd={addPackagingToDraft}
        />
      ) : null}
      {impactReport ? (
        <PriceChangeImpactSheet
          report={impactReport}
          onClose={() => {
            setImpactReport(null);
            showSuccess(t("recipes.saved"));
            router.back();
          }}
          onReview={() => {
            const { source } = impactReport;
            setImpactReport(null);
            router.push({
              pathname: "/impact",
              params: { kind: source.type, id: source.id },
            });
          }}
          onSelectDish={(recipeId) => {
            setImpactReport(null);
            router.push(`/recipe/${recipeId}`);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}
