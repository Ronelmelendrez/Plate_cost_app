import { Decimal } from 'decimal.js';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import {
  formatCurrency,
  formatDecimalInput,
  parseFormattedDecimalInput,
} from '@core/costing/money';
import type { ContributionInput } from '@core/costing/monthlyBreakEven';
import type { salesPlan as salesPlanTable } from '@core/db/schema';
import { Colors } from '@shared/theme';
import { TextField } from '@shared/ui';

import { SectionCard } from './SectionCard';

export function ExpectedMenuMixPanel({
  dishes,
  salesPlan,
  channelId,
  currency,
  locale,
  shareDraft,
  expectedDraft,
  onChangeShare,
  onChangeExpected,
  onSave,
  onOpenDish,
}: {
  dishes: ContributionInput[];
  salesPlan: (typeof salesPlanTable.$inferSelect)[];
  channelId: string;
  currency: string;
  locale: string;
  shareDraft: Record<string, string>;
  expectedDraft: Record<string, string>;
  onChangeShare: (recipeId: string, value: string) => void;
  onChangeExpected: (recipeId: string, value: string) => void;
  onSave: (recipeId: string, shareValue: string, expectedValue: string) => void;
  onOpenDish: (recipeId: string) => void;
}) {
  const { t } = useTranslation();

  const rows = dishes.map((dish) => {
    const plan = salesPlan.find(
      (row) => row.recipeId === dish.id && row.channelId === channelId,
    );
    return {
      dish,
      share: shareDraft[dish.id] ?? plan?.sharePct ?? '',
      expected: expectedDraft[dish.id] ?? '',
    };
  });

  const hasShares = rows.some((row) => row.share.trim() !== '');
  const assignedShare = rows.reduce(
    (total, row) =>
      total.plus(parseFormattedDecimalInput(row.share, locale) ?? 0),
    new Decimal(0),
  );
  const hasExpected = rows.some((row) => row.expected.trim() !== '');
  const totalExpected = rows.reduce(
    (total, row) =>
      total.plus(parseFormattedDecimalInput(row.expected, locale) ?? 0),
    new Decimal(0),
  );

  const formatShare = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
  });
  const formatCount = new Intl.NumberFormat(locale);

  if (dishes.length === 0) {
    return (
      <SectionCard title={t('breakeven.menuMix')}>
        <Text className="rounded-2xl border border-line bg-bg p-4 font-inter text-[13px] leading-[18px] text-muted">
          {t('breakeven.menuMixEmpty')}
        </Text>
      </SectionCard>
    );
  }

  return (
    <SectionCard title={t('breakeven.menuMix')} hint={t('breakeven.menuMixHint')}>
      <View className="flex-row rounded-2xl border border-line bg-bg">
        <View className="min-w-0 flex-1 items-center gap-0.5 px-2 py-2.5">
          <Text
            numberOfLines={1}
            className="font-inter-semibold text-[10px] uppercase tracking-[0.6px] text-muted">
            {t('breakeven.assignedShare')}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            className="font-inter-bold text-[13px] text-ink">
            {hasShares ? `${formatShare.format(assignedShare.toNumber())}%` : t('breakeven.sharePlaceholder')}
          </Text>
        </View>
        <View className="min-w-0 flex-1 items-center gap-0.5 border-l border-line px-2 py-2.5">
          <Text
            numberOfLines={1}
            className="font-inter-semibold text-[10px] uppercase tracking-[0.6px] text-muted">
            {t('breakeven.expectedPlates')}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            className="font-inter-bold text-[13px] text-ink">
            {hasExpected ? formatCount.format(totalExpected.toNumber()) : '—'}
          </Text>
        </View>
      </View>

      {rows.map(({ dish, share, expected }) => (
        <View key={dish.id} className="gap-3 rounded-2xl border border-line bg-bg p-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('breakeven.openDish', { name: dish.name })}
            onPress={() => onOpenDish(dish.id)}
            className="min-h-12 flex-row items-center justify-between gap-3">
            <View className="min-w-0 flex-1 gap-0.5">
              <Text
                numberOfLines={1}
                className="font-inter-semibold text-[15px] leading-[20px] text-ink">
                {dish.name}
              </Text>
              <Text
                numberOfLines={1}
                className="font-inter text-[12px] leading-[16px] text-muted">
                {formatCurrency(dish.contribution, currency, locale)} {t('breakeven.contributionUnit')}
              </Text>
            </View>
            <SymbolView
              name={{
                ios: 'chevron.right',
                android: 'chevron_right',
                web: 'chevron_right',
              }}
              tintColor={Colors.light.tabIconDefault}
              size={16}
            />
          </Pressable>

          <View className="flex-row gap-3">
            <View className="min-w-0 flex-1">
              <TextField
                label={t('breakeven.salesShare')}
                accessibilityLabel={t('breakeven.shareLabel', { name: dish.name })}
                value={share}
                placeholder={t('breakeven.sharePlaceholder')}
                suffix="%"
                keyboardType="decimal-pad"
                onChangeText={(value) =>
                  onChangeShare(dish.id, formatDecimalInput(value, locale))
                }
                onBlur={() => void onSave(dish.id, share, expected)}
              />
            </View>
            <View className="min-w-0 flex-1">
              <TextField
                label={t('breakeven.expectedPlates')}
                accessibilityLabel={t('breakeven.expectedSalesLabel', { name: dish.name })}
                value={expected}
                placeholder="—"
                keyboardType="decimal-pad"
                onChangeText={(value) => onChangeExpected(dish.id, value)}
                onBlur={() => void onSave(dish.id, share, expected)}
              />
            </View>
          </View>
        </View>
      ))}
    </SectionCard>
  );
}
