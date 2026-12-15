import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { formatCurrency } from '@core/costing/money';
import type { MonthlySnapshotResult } from '@features/breakeven';
import { Button } from '@shared/ui';

function SnapshotMetric({
  label,
  value,
  divided,
}: {
  label: string;
  value: string;
  divided: boolean;
}) {
  return (
    <View
      className={`min-w-0 flex-1 items-center gap-0.5 px-1 py-2.5 ${
        divided ? 'border-l border-line' : ''
      }`}>
      <Text
        numberOfLines={1}
        className="font-inter-semibold text-[10px] uppercase tracking-[0.6px] text-muted">
        {label}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
        className="font-inter-semibold text-[13px] text-ink">
        {value}
      </Text>
    </View>
  );
}

export function MonthlyNeededSalesPanel({
  snapshot,
  currency,
  locale,
  onOpenPlan,
}: {
  snapshot: MonthlySnapshotResult;
  currency: string;
  locale: string;
  onOpenPlan: () => void;
}) {
  const { t } = useTranslation();
  const platesNeeded = snapshot.platesNeeded;
  const hasCosts = snapshot.expenseCount > 0 || snapshot.targetProfit.gt(0);

  let detail: string;
  if (snapshot.expenseCount === 0 && snapshot.targetProfit.lte(0)) {
    detail = t('dashboard.monthlySnapshotEmpty');
  } else if (platesNeeded === null) {
    detail = t('dashboard.monthlySnapshotNoContribution');
  } else if (snapshot.platesPerDay) {
    detail = t('dashboard.monthlyPlatesPerDay', {
      rate: new Intl.NumberFormat(locale, {
        maximumFractionDigits: 1,
      }).format(snapshot.platesPerDay.toNumber()),
      days: snapshot.daysOpen,
    });
  } else {
    detail = t('dashboard.monthlyPlatesNeeded', { count: platesNeeded });
  }

  const stats = [
    {
      label: t('dashboard.monthlyExpensesLabel'),
      value: formatCurrency(snapshot.monthlyExpenses, currency, locale),
    },
    {
      label: t('dashboard.monthlyTargetLabel'),
      value: formatCurrency(snapshot.targetProfit, currency, locale),
    },
  ];
  if (platesNeeded !== null) {
    stats.push({
      label: t('dashboard.monthlyContributionLabel'),
      value: formatCurrency(snapshot.contributionPerPlate, currency, locale),
    });
  }

  return (
    <View className="gap-3 rounded-3xl border border-line bg-surface p-4 shadow-sm">
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1 gap-1">
          <Text className="font-inter-bold text-[15px] leading-[20px] text-ink">
            {t('dashboard.monthlySnapshotTitle')}
          </Text>
          <Text
            numberOfLines={2}
            className="font-inter text-[13px] leading-[18px] text-muted">
            {detail}
          </Text>
        </View>
        {platesNeeded !== null ? (
          <View className="shrink-0 items-center rounded-2xl bg-brandSoft px-3 py-2">
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              className="font-inter-extrabold text-[20px] leading-[24px] text-brand">
              {new Intl.NumberFormat(locale).format(platesNeeded)}
            </Text>
            <Text
              numberOfLines={1}
              className="mt-0.5 font-inter-semibold text-[10px] uppercase tracking-[0.5px] text-brand">
              {t('breakeven.plates')}
            </Text>
          </View>
        ) : null}
      </View>

      {hasCosts ? (
        <View className="flex-row rounded-2xl border border-line bg-bg">
          {stats.map((stat, index) => (
            <SnapshotMetric
              key={stat.label}
              label={stat.label}
              value={stat.value}
              divided={index > 0}
            />
          ))}
        </View>
      ) : null}

      <Button
        label={t('dashboard.monthlySnapshotOpen')}
        variant="secondary"
        onPress={onOpenPlan}
      />
    </View>
  );
}
