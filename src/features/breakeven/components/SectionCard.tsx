import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

export function SectionCard({
  title,
  hint,
  accessory,
  children,
}: {
  title: string;
  hint?: string;
  accessory?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View className="gap-4 rounded-3xl border border-line bg-surface p-4 shadow-sm">
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1 gap-1">
          <Text className="font-inter-extrabold text-[17px] leading-[22px] text-ink">
            {title}
          </Text>
          {hint ? (
            <Text className="font-inter text-[13px] leading-[18px] text-muted">
              {hint}
            </Text>
          ) : null}
        </View>
        {accessory}
      </View>
      {children}
    </View>
  );
}
