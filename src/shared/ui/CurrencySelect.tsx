import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Colors } from '@shared/theme';
import { getCurrencyOptions, type CurrencyOption } from './currencyOptions';

interface CurrencySelectProps {
  label: string;
  value: string;
  onChange: (code: string) => void;
  locale: string;
  helperText?: string;
  accessibilityLabel?: string;
}

export function CurrencySelect({
  label,
  value,
  onChange,
  locale,
  helperText,
  accessibilityLabel,
}: CurrencySelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const options = getCurrencyOptions(value, locale);
  const selectedOption =
    options.find((option) => option.code === value.toUpperCase()) ??
    ({ code: value, name: value, symbol: value } satisfies CurrencyOption);

  return (
    <View className="gap-2">
      <Text className="font-inter-semibold text-sm text-ink">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        accessibilityLabel={accessibilityLabel ?? label}
        onPress={() => setIsOpen((open) => !open)}
        className="min-h-12 flex-row items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3">
        <View className="min-w-0 flex-1 flex-row items-baseline gap-2">
          <Text className="font-inter-extrabold text-base text-ink">{selectedOption.code}</Text>
          <Text numberOfLines={1} className="min-w-0 flex-1 font-inter text-sm text-muted">
            {selectedOption.name}
          </Text>
        </View>
        <SymbolView
          name={
            isOpen
              ? { ios: 'chevron.up', android: 'arrow_drop_up', web: 'arrow_drop_up' }
              : { ios: 'chevron.down', android: 'arrow_drop_down', web: 'arrow_drop_down' }
          }
          tintColor={Colors.light.tabIconDefault}
          size={20}
        />
      </Pressable>

      {isOpen ? (
        <View className="overflow-hidden rounded-xl border border-line bg-surface">
          <ScrollView nestedScrollEnabled style={{ maxHeight: 264 }}>
            {options.map((option) => {
              const selected = option.code === selectedOption.code;
              return (
                <Pressable
                  key={option.code}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={`${option.code} ${option.name}`}
                  onPress={() => {
                    onChange(option.code);
                    setIsOpen(false);
                  }}
                  className="min-h-12 flex-row items-center gap-3 border-b border-line px-3"
                  style={selected ? { backgroundColor: Colors.light.brandSoft } : undefined}>
                  <Text className="w-12 font-inter-extrabold text-[15px] text-ink">
                    {option.code}
                  </Text>
                  <Text numberOfLines={1} className="min-w-0 flex-1 font-inter text-[15px] text-ink">
                    {option.name}
                  </Text>
                  <Text className="font-inter text-[15px] text-muted">{option.symbol}</Text>
                  {selected ? (
                    <SymbolView
                      name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                      tintColor={Colors.light.tint}
                      size={18}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {helperText ? (
        <Text className="font-inter text-sm text-muted">{helperText}</Text>
      ) : null}
    </View>
  );
}
