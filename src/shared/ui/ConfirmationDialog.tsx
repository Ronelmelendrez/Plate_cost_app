import { Modal, Pressable, Text, View } from 'react-native';

import { Colors } from '@shared/theme';

export interface ConfirmationDialogAction {
  label: string;
  onPress: () => void;
  variant: 'primary' | 'secondary' | 'destructive';
}

interface ConfirmationDialogProps {
  visible: boolean;
  title: string;
  message: string;
  actions: ConfirmationDialogAction[];
  dismissLabel: string;
  onDismiss: () => void;
}

export function ConfirmationDialog({
  visible,
  title,
  message,
  actions,
  dismissLabel,
  onDismiss,
}: ConfirmationDialogProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
      statusBarTranslucent>
      <View className="flex-1 items-center justify-center p-5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={dismissLabel}
          onPress={onDismiss}
          className="absolute inset-0 bg-black/40"
        />
        <View
          accessibilityViewIsModal
          className="w-full max-w-md gap-4 rounded-3xl border border-line bg-surface p-5 shadow-xl">
          <View className="gap-2">
            <Text accessibilityRole="header" className="font-inter-semibold text-xl text-ink">
              {title}
            </Text>
            <Text className="font-inter text-sm leading-5 text-muted">{message}</Text>
          </View>
          <View className={actions.length > 2 ? 'gap-2' : 'flex-row gap-3'}>
            {actions.map((action) => {
              const isSecondary = action.variant === 'secondary';
              const backgroundColor = action.variant === 'destructive'
                ? Colors.light.bad
                : Colors.light.tint;

              return (
                <Pressable
                  key={action.label}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  onPress={action.onPress}
                  className={`min-h-12 items-center justify-center rounded-2xl px-3 ${
                    actions.length > 2 ? '' : 'flex-1'
                  } ${isSecondary ? 'border border-line bg-surface' : ''}`}
                  style={isSecondary ? undefined : { backgroundColor }}>
                  <Text className={`font-inter-semibold text-sm ${
                    isSecondary ? 'text-ink' : 'text-white'
                  }`}>{action.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}
