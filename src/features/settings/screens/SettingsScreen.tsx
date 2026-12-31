import { useCanGoBack, useFocusEffect, usePreventRemove } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import i18n from '@shared/i18n';
import { APP_LANGUAGES } from '@shared/i18n/languages';

import { createDrizzleClient } from '@core/db/client';
import { currencyFractionDigits, formatDecimalInput } from '@core/costing/money';
import {
  BackupValidationError,
  pickAndMergeBackup,
  recordBackupExport,
  shareBackupFile,
  SharingUnavailableError,
} from '@features/backup';
import {
  getAvailableRoundingRules,
  getDefaultRoundingRule,
} from '@core/costing/suggestedPrice';
import {
  getAppSettings,
  listSalesChannels,
  saveSettings,
  validateSettingsDraft,
  type AppSettingsDraft,
  type SalesChannelDraft,
} from '../data/settingsRepository';
import { ChannelSettingsRow } from '../components/ChannelSettingsRow';
import {
  Button,
  ConfirmationDialog,
  CurrencySelect,
  SkeletonBlock,
  TextField,
  useToast,
} from '@shared/ui';
import { HERO_GRADIENT, HERO_TOP } from '@shared/theme';

type SettingsDraftSnapshot = {
  settings: AppSettingsDraft;
  channels: SalesChannelDraft[];
};

type PendingLeave =
  | { kind: 'navigation'; repeat: () => void }
  | { kind: 'exit' };

function SectionCard({
  title,
  hint,
  onPress,
  expanded,
  accessory,
  children,
}: {
  title: string;
  hint?: string;
  onPress?: () => void;
  expanded?: boolean;
  accessory?: ReactNode;
  children?: ReactNode;
}) {
  const header = (
    <View className="min-w-0 flex-1 gap-1">
      <Text className="font-inter-extrabold text-[17px] leading-[22px] text-ink">{title}</Text>
      {hint ? (
        <Text className="font-inter text-[13px] leading-[18px] text-muted">{hint}</Text>
      ) : null}
    </View>
  );

  return (
    <View className="gap-4 rounded-3xl border border-line bg-surface p-4 shadow-sm">
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={title}
          onPress={onPress}
          className="min-h-12 flex-row items-center justify-between gap-3">
          {header}
          {accessory}
        </Pressable>
      ) : (
        <View className="flex-row items-center justify-between gap-3">
          {header}
          {accessory}
        </View>
      )}
      {children}
    </View>
  );
}

function SettingsLoadingSkeleton({
  label,
  bottomInset,
}: {
  label: string;
  bottomInset: number;
}) {
  return (
    <>
      <ScrollView
        className="flex-1 bg-bg"
        contentContainerStyle={{
          gap: 16,
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 24,
        }}>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={label}
          className="gap-4">
          {[0, 1, 2, 3, 4, 5].map((card) => (
            <View
              key={card}
              className="gap-4 rounded-3xl border border-line bg-surface p-4 shadow-sm">
              <View className="flex-row items-center justify-between gap-3">
                <SkeletonBlock className="h-5 w-1/3 rounded-full" />
                {card > 1 ? (
                  <SkeletonBlock className="h-3 w-12 rounded-full" />
                ) : null}
              </View>
              {card === 2 || card === 3 ? null : card === 4 ? (
                <>
                  {[0, 1].map((row) => (
                    <View
                      key={row}
                      className="min-h-12 flex-row items-center justify-between gap-3 rounded-2xl border border-line bg-bg px-3">
                      <SkeletonBlock className="h-4 w-1/2 rounded-full" />
                      <SkeletonBlock className="h-3 w-1/5 rounded-full" />
                    </View>
                  ))}
                  <SkeletonBlock className="h-12 w-full rounded-2xl" />
                </>
              ) : card === 5 ? (
                [0, 1].map((row) => (
                  <SkeletonBlock
                    key={row}
                    className="h-12 w-full rounded-2xl"
                  />
                ))
              ) : (
                <>
                  {[0, 1].slice(0, card === 0 ? 2 : 1).map((field) => (
                    <View key={field} className="gap-2">
                      <SkeletonBlock className="h-3 w-1/4 rounded-full" />
                      <SkeletonBlock className="h-12 w-full rounded-2xl" />
                    </View>
                  ))}
                  {card === 1 ? (
                    <View className="flex-row gap-2">
                      <SkeletonBlock className="h-12 flex-1 rounded-2xl" />
                      <SkeletonBlock className="h-12 flex-1 rounded-2xl" />
                    </View>
                  ) : null}
                </>
              )}
            </View>
          ))}
        </View>
      </ScrollView>
      <View
        className="border-t border-line bg-bg px-4 pt-3"
        style={{ paddingBottom: Math.max(12, bottomInset) }}>
        <SkeletonBlock className="h-14 w-full rounded-2xl" />
      </View>
    </>
  );
}

export default function SettingsScreen() {
  const sqlite = useSQLiteContext();
  const database = useMemo(() => createDrizzleClient(sqlite), [sqlite]);
  const { t } = useTranslation();
  const { showSuccess } = useToast();
  const insets = useSafeAreaInsets();
  const canGoBack = useCanGoBack();
  const [settings, setSettings] = useState<AppSettingsDraft | null>(null);
  const [savedDraft, setSavedDraft] = useState<SettingsDraftSnapshot | null>(null);
  const [savedCurrencyCode, setSavedCurrencyCode] = useState('');
  const [channels, setChannels] = useState<SalesChannelDraft[]>([]);
  const [expandedChannelId, setExpandedChannelId] = useState<string>();
  const [isMoreOptionsOpen, setIsMoreOptionsOpen] = useState(false);
  const [isTaxOpen, setIsTaxOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [backupError, setBackupError] = useState('');
  const [isBackupBusy, setIsBackupBusy] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave | null>(null);

  const hasUnsavedChanges = Boolean(
    isReady &&
      settings &&
      savedDraft &&
      JSON.stringify({ settings, channels }) !== JSON.stringify(savedDraft),
  );

  const loadSettings = useCallback(async () => {
    setLoadError('');
    setIsLoading(true);
    try {
      const [storedSettings, storedChannels] = await Promise.all([
        getAppSettings(database),
        listSalesChannels(database),
      ]);
      const draft: AppSettingsDraft = {
        locale: storedSettings.locale,
        appLanguage: storedSettings.appLanguage,
        currencyCode: storedSettings.currencyCode,
        unitSystem: storedSettings.unitSystem,
        cupMl: storedSettings.cupMl,
        tablespoonMl: storedSettings.tablespoonMl,
        pricesIncludeTax: storedSettings.pricesIncludeTax,
        taxPct: storedSettings.taxPct,
        wastePct: storedSettings.wastePct,
        targetMarginPct: storedSettings.targetMarginPct,
        feesOnTaxIncludedPrice: storedSettings.feesOnTaxIncludedPrice,
        roundingRule:
          storedSettings.roundingRule === 'auto'
            ? getDefaultRoundingRule(storedSettings.currencyCode, storedSettings.locale)
            : storedSettings.roundingRule,
      };
      const channelDrafts = storedChannels.map((channel) => ({
        id: channel.id,
        name: channel.name,
        commissionPct: channel.commissionPct,
        paymentFeePct: channel.paymentFeePct,
        isDefault: channel.isDefault,
      }));
      setSettings(draft);
      setSavedDraft({ settings: draft, channels: channelDrafts });
      // Only switch when the stored language actually differs. Calling
      // changeLanguage() unconditionally emits `languageChanged` every time,
      // which gives every useTranslation() hook a new `t`, recreating this
      // callback and re-triggering the useFocusEffect below in a loop.
      if (i18n.language !== storedSettings.appLanguage) {
        await i18n.changeLanguage(storedSettings.appLanguage);
      }
      setSavedCurrencyCode(storedSettings.currencyCode);
      setChannels(channelDrafts);
      setIsReady(true);
    } catch (error) {
      console.error('Unable to load settings.', error);
      setLoadError(t('settings.loadError'));
    } finally {
      setIsLoading(false);
    }
  }, [database, t]);

  useFocusEffect(
    useCallback(() => {
      if (!hasUnsavedChanges) {
        void loadSettings();
      }
    }, [hasUnsavedChanges, loadSettings]),
  );

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!hasUnsavedChanges) {
          return false;
        }
        if (isSaving) {
          return true;
        }
        if (canGoBack) {
          return false;
        }
        setPendingLeave({ kind: 'exit' });
        return true;
      });
      return () => subscription.remove();
    }, [canGoBack, hasUnsavedChanges, isSaving]),
  );

  usePreventRemove(
    hasUnsavedChanges,
    useCallback(({ repeat }) => {
      setPendingLeave({ kind: 'navigation', repeat });
    }, []),
  );

  const updateSettings = (patch: Partial<AppSettingsDraft>) => {
    setFormError('');
    setSettings((current) => (current ? { ...current, ...patch } : current));
  };

  const updateCurrencyCode = (currencyCode: string) => {
    if (!settings) {
      return;
    }
    updateSettings({
      currencyCode,
      roundingRule: getDefaultRoundingRule(currencyCode, settings.locale),
    });
  };

  const updateChannel = (id: string, patch: Partial<SalesChannelDraft>) => {
    setFormError('');
    setChannels((current) =>
      current.map((channel) => (channel.id === id ? { ...channel, ...patch } : channel)),
    );
  };

  const addChannel = () => {
    const id = `draft-${Date.now()}`;
    setChannels((current) => [
      ...current,
      { id, name: '', commissionPct: '0', paymentFeePct: '0', isDefault: false },
    ]);
    setExpandedChannelId(id);
  };

  const handleSave = async () => {
    if (!settings) {
      return false;
    }
    const drafts = channels.map((channel) =>
      channel.id?.startsWith('draft-') ? { ...channel, id: undefined } : channel,
    );
    const validation = validateSettingsDraft(settings, drafts);
    if (validation) {
      setFormError(t(`settings.${validation}Error`));
      return false;
    }

    setIsSaving(true);
    setFormError('');
    try {
      await saveSettings(database, settings, drafts);
      setSavedDraft({ settings, channels });
      await i18n.changeLanguage(settings.appLanguage);
      await loadSettings();
      showSuccess(t('settings.saved'));
      return true;
    } catch (error) {
      console.error('Unable to save settings.', error);
      setFormError(t('settings.saveError'));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const resolvePendingLeave = async (choice: 'save' | 'discard') => {
    const leave = pendingLeave;
    if (!leave) {
      return;
    }

    if (choice === 'save') {
      const didSave = await handleSave();
      if (!didSave) {
        return;
      }
    } else if (savedDraft) {
      setSettings(savedDraft.settings);
      setChannels(savedDraft.channels);
      setFormError('');
    }

    setPendingLeave(null);
    if (leave.kind === 'navigation') {
      leave.repeat();
    } else {
      BackHandler.exitApp();
    }
  };

  const handleBackupExport = async () => {
    setIsBackupBusy(true);
    setBackupError('');
    try {
      await shareBackupFile(database, t('settings.backupShareTitle'));
      showSuccess(t('settings.backupCreated'));
      try {
        await recordBackupExport(database);
      } catch (error) {
        console.error('Unable to update the backup reminder after export.', error);
        setBackupError(t('settings.backupReminderSaveError'));
      }
    } catch (error) {
      console.error('Unable to create or share a backup.', error);
      setBackupError(
        error instanceof SharingUnavailableError
          ? t('settings.sharingUnavailable')
          : t('settings.backupExportError'),
      );
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleBackupImport = async () => {
    setIsBackupBusy(true);
    setBackupError('');
    try {
      const result = await pickAndMergeBackup(database);
      if (!result) {
        return;
      }
      await loadSettings();
      showSuccess(t('settings.backupMerged', { count: result.addedCount }));
    } catch (error) {
      console.error('Unable to merge the selected backup.', error);
      setBackupError(
        error instanceof BackupValidationError
          ? t('settings.backupInvalid')
          : t('settings.backupImportError'),
      );
    } finally {
      setIsBackupBusy(false);
    }
  };

  const hero = (
    <LinearGradient
      colors={HERO_GRADIENT}
      style={{ paddingHorizontal: 16, paddingBottom: 18, paddingTop: 8 }}>
      <Text
        accessibilityRole="header"
        className="font-inter-extrabold text-[30px] leading-[36px] text-white">
        {t('settings.title')}
      </Text>
      <Text className="mt-1 font-inter text-[13px] leading-[18px] text-white">
        {t('settings.subtitle')}
      </Text>
    </LinearGradient>
  );

  if (isLoading && !settings) {
    return (
      <SafeAreaView edges={['top']} className="flex-1" style={{ backgroundColor: HERO_TOP }}>
        {hero}
        <SettingsLoadingSkeleton
          label={t('settings.loading')}
          bottomInset={insets.bottom}
        />
      </SafeAreaView>
    );
  }

  const currencyForRounding =
    settings && /^[A-Z]{3}$/.test(settings.currencyCode)
      ? settings.currencyCode
      : savedCurrencyCode;
  const roundingRules = settings
    ? getAvailableRoundingRules(currencyFractionDigits(currencyForRounding, settings.locale))
    : [];

  return (
    <SafeAreaView edges={['top']} className="flex-1" style={{ backgroundColor: HERO_TOP }}>
      {hero}
      {loadError ? (
        <View className="flex-1 bg-bg">
          <View className="m-4 gap-3 rounded-2xl border border-line bg-badSoft p-4">
            <Text accessibilityRole="alert" className="font-inter text-[14px] leading-[20px] text-bad">
              {loadError}
            </Text>
            <Button label={t('settings.retry')} onPress={() => void loadSettings()} />
          </View>
        </View>
      ) : settings ? (
        <>
          <ScrollView
            className="flex-1 bg-bg"
            contentContainerStyle={{
              gap: 16,
              paddingHorizontal: 16,
              paddingTop: 16,
              paddingBottom: 24,
            }}
            keyboardShouldPersistTaps="handled">
            {formError ? (
              <View className="rounded-2xl border border-line bg-badSoft p-3.5">
                <Text
                  accessibilityRole="alert"
                  className="font-inter text-[14px] leading-[20px] text-bad">
                  {formError}
                </Text>
              </View>
            ) : null}
            <SectionCard title={t('settings.language')} hint={t('settings.languageHint')}>
              <View className="flex-row gap-2">
                {APP_LANGUAGES.map(({ code, labelKey }) => {
                  const selected = settings.appLanguage === code;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={t(labelKey)}
                      onPress={() => updateSettings({ appLanguage: code })}
                      key={code}
                      className={`min-h-12 flex-1 items-center justify-center rounded-2xl border px-3 ${
                        selected ? 'border-brand bg-brandSoft' : 'border-line bg-bg'
                      }`}>
                      <Text
                        className={`font-inter-semibold text-[15px] ${
                          selected ? 'text-brand' : 'text-ink'
                        }`}>
                        {t(labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </SectionCard>

            <SectionCard title={t('settings.costing')}>
              <TextField
                label={t('settings.wasteBuffer')}
                value={settings.wastePct}
                onChangeText={(wastePct) => updateSettings({ wastePct })}
                onBlur={() =>
                  updateSettings({
                    wastePct: formatDecimalInput(settings.wastePct, settings.locale),
                  })
                }
                keyboardType="decimal-pad"
                suffix="%"
                helperText={t('settings.wasteHelp')}
              />
              <TextField
                label={t('settings.targetMargin')}
                value={settings.targetMarginPct}
                onChangeText={(targetMarginPct) => updateSettings({ targetMarginPct })}
                onBlur={() =>
                  updateSettings({
                    targetMarginPct: formatDecimalInput(
                      settings.targetMarginPct,
                      settings.locale,
                    ),
                  })
                }
                keyboardType="decimal-pad"
                suffix="%"
              />
            </SectionCard>

            <SectionCard title={t('settings.currency')}>
              <CurrencySelect
                label={t('settings.currencyCode')}
                value={settings.currencyCode}
                onChange={updateCurrencyCode}
                locale={settings.locale}
                helperText={t('settings.currencyHelp')}
                accessibilityLabel={t('settings.currencyCode')}
              />
              {settings.currencyCode !== savedCurrencyCode ? (
                <Text className="font-inter text-[13px] leading-[18px] text-muted">
                  {t('settings.currencyWarning')}
                </Text>
              ) : null}
              <View className="gap-2">
                <Text className="font-inter-semibold text-[15px] text-ink">
                  {t('settings.unitSystem')}
                </Text>
                <View className="flex-row gap-2">
                  {(['metric', 'us'] as const).map((unitSystem) => {
                    const selected = settings.unitSystem === unitSystem;
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={t(`settings.${unitSystem}`)}
                        onPress={() => updateSettings({ unitSystem })}
                        key={unitSystem}
                        className={`min-h-12 flex-1 items-center justify-center rounded-2xl border px-3 ${
                          selected ? 'border-brand bg-brandSoft' : 'border-line bg-bg'
                        }`}>
                        <Text
                          className={`font-inter-semibold text-[15px] ${
                            selected ? 'text-brand' : 'text-ink'
                          }`}>
                          {t(`settings.${unitSystem}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </SectionCard>

            <SectionCard
              title={t('settings.tax')}
              onPress={() => setIsTaxOpen((open) => !open)}
              expanded={isTaxOpen}
              accessory={
                <Text className="font-inter-semibold text-[14px] text-brand">
                  {isTaxOpen ? t('settings.closeSection') : t('settings.edit')}
                </Text>
              }>
              {isTaxOpen ? (
                <View className="gap-4">
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityState={{ checked: settings.pricesIncludeTax }}
                    accessibilityLabel={t('settings.pricesIncludeTax')}
                    onPress={() =>
                      updateSettings({ pricesIncludeTax: !settings.pricesIncludeTax })
                    }
                    className="min-h-12 flex-row items-center justify-between gap-3">
                    <Text className="min-w-0 flex-1 font-inter text-[15px] text-ink">
                      {t('settings.pricesIncludeTax')}
                    </Text>
                    <Text className="font-inter-semibold text-[15px] text-brand">
                      {settings.pricesIncludeTax ? t('settings.on') : t('settings.off')}
                    </Text>
                  </Pressable>
                  {settings.pricesIncludeTax ? (
                    <TextField
                      label={t('settings.taxRate')}
                      value={settings.taxPct}
                      onChangeText={(taxPct) => updateSettings({ taxPct })}
                      onBlur={() =>
                        updateSettings({
                          taxPct: formatDecimalInput(settings.taxPct, settings.locale),
                        })
                      }
                      keyboardType="decimal-pad"
                      suffix="%"
                    />
                  ) : null}
                </View>
              ) : null}
            </SectionCard>

            <SectionCard
              title={t('settings.moreOptions')}
              onPress={() => setIsMoreOptionsOpen((open) => !open)}
              expanded={isMoreOptionsOpen}
              accessory={
                <Text className="font-inter-semibold text-[14px] text-brand">
                  {isMoreOptionsOpen ? t('settings.closeSection') : t('settings.edit')}
                </Text>
              }>
              {isMoreOptionsOpen ? (
                <View className="gap-4">
                  <TextField
                    label={t('settings.cupSize')}
                    value={settings.cupMl}
                    onChangeText={(cupMl) => updateSettings({ cupMl })}
                    onBlur={() =>
                      updateSettings({
                        cupMl: formatDecimalInput(settings.cupMl, settings.locale),
                      })
                    }
                    keyboardType="decimal-pad"
                    suffix="ml"
                  />
                  <TextField
                    label={t('settings.tablespoonSize')}
                    value={settings.tablespoonMl}
                    onChangeText={(tablespoonMl) => updateSettings({ tablespoonMl })}
                    onBlur={() =>
                      updateSettings({
                        tablespoonMl: formatDecimalInput(
                          settings.tablespoonMl,
                          settings.locale,
                        ),
                      })
                    }
                    keyboardType="decimal-pad"
                    suffix="ml"
                  />
                  <View className="gap-2">
                    <Text className="font-inter-semibold text-[15px] text-ink">
                      {t('settings.suggestedPriceRounding')}
                    </Text>
                    <View className="flex-row flex-wrap gap-2">
                      {roundingRules.map((roundingRule) => {
                        const selected = settings.roundingRule === roundingRule;
                        return (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            accessibilityLabel={t(`settings.roundingRules.${roundingRule}`)}
                            onPress={() => updateSettings({ roundingRule })}
                            key={roundingRule}
                            className={`min-h-12 items-center justify-center rounded-2xl border px-3 ${
                              selected ? 'border-brand bg-brandSoft' : 'border-line bg-bg'
                            }`}>
                            <Text
                              className={`font-inter-semibold text-[14px] ${
                                selected ? 'text-brand' : 'text-ink'
                              }`}>
                              {t(`settings.roundingRules.${roundingRule}`)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityState={{ checked: settings.feesOnTaxIncludedPrice }}
                    accessibilityLabel={t('settings.feesOnTaxIncludedPrice')}
                    onPress={() =>
                      updateSettings({
                        feesOnTaxIncludedPrice: !settings.feesOnTaxIncludedPrice,
                      })
                    }
                    className="min-h-12 flex-row items-center justify-between gap-3">
                    <Text className="min-w-0 flex-1 font-inter text-[15px] text-ink">
                      {t('settings.feesOnTaxIncludedPrice')}
                    </Text>
                    <Text className="font-inter-semibold text-[15px] text-brand">
                      {settings.feesOnTaxIncludedPrice
                        ? t('settings.grossPrice')
                        : t('settings.netPrice')}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </SectionCard>

            <SectionCard title={t('settings.salesChannels')} hint={t('settings.channelHelp')}>
              {channels.map((channel) => (
                <ChannelSettingsRow
                  channel={channel}
                  locale={settings.locale}
                  expanded={expandedChannelId === channel.id}
                  onToggle={() =>
                    setExpandedChannelId((current) =>
                      current === channel.id ? undefined : channel.id,
                    )
                  }
                  onChange={(patch) => updateChannel(channel.id ?? '', patch)}
                  key={channel.id}
                />
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('settings.addChannel')}
                onPress={addChannel}
                className="min-h-12 items-center justify-center rounded-2xl border border-line bg-bg px-4">
                <Text className="font-inter-semibold text-[15px] text-ink">
                  {t('settings.addChannel')}
                </Text>
              </Pressable>
            </SectionCard>

            <SectionCard title={t('settings.backup')} hint={t('settings.backupHelp')}>
              {backupError ? (
                <Text accessibilityRole="alert" className="font-inter text-[14px] text-bad">
                  {backupError}
                </Text>
              ) : null}
              <Button
                label={t('settings.createBackup')}
                variant="secondary"
                onPress={() => void handleBackupExport()}
                disabled={!isReady || isBackupBusy}
              />
              <Button
                label={t('settings.mergeBackup')}
                variant="secondary"
                onPress={() => void handleBackupImport()}
                disabled={!isReady || isBackupBusy}
              />
            </SectionCard>

            <Text className="font-inter text-[13px] leading-[18px] text-muted">
              {t('settings.legalNote')}
            </Text>
          </ScrollView>

          <View
            className="border-t border-line bg-bg px-4 pt-3"
            style={{ paddingBottom: Math.max(12, insets.bottom) }}>
            <Button
              label={t('settings.save')}
              onPress={() => void handleSave()}
              disabled={!isReady || isSaving}
            />
          </View>
        </>
      ) : null}
      <ConfirmationDialog
        visible={pendingLeave !== null}
        title={t('settings.unsavedChangesTitle')}
        message={t('settings.unsavedChangesMessage')}
        dismissLabel={t('settings.keepEditing')}
        onDismiss={() => setPendingLeave(null)}
        actions={[
          {
            label: t('settings.save'),
            variant: 'primary',
            onPress: () => void resolvePendingLeave('save'),
          },
          {
            label: t('settings.discardChanges'),
            variant: 'destructive',
            onPress: () => void resolvePendingLeave('discard'),
          },
          {
            label: t('settings.keepEditing'),
            variant: 'secondary',
            onPress: () => setPendingLeave(null),
          },
        ]}
      />
    </SafeAreaView>
  );
}
