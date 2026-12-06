import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';

export function SkeletonBlock({
  className,
  style,
}: {
  className: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={`bg-line ${className}`}
      style={style}
    />
  );
}
