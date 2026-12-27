import { Modal, Pressable, Text, View } from 'react-native';

import { Colors } from '@shared/theme';

interface ConfirmationDialogProps {
  visible: boolean;
  title: string;
  message: string;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  confirmVariant?: 'primary' | 'destructive';
}

export function ConfirmationDialog({
  visible,
  title,
  message,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  confirmVariant = 'primary',
}: ConfirmationDialogProps) {
  const isDestructive = confirmVariant === 'destructive';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent>
      <View className="flex-1 items-center justify-center p-5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={cancelLabel}
          onPress={onCancel}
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
          <View className="flex-row gap-3">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              onPress={onCancel}
              className="min-h-12 flex-1 items-center justify-center rounded-2xl border border-line bg-surface px-3">
              <Text className="font-inter-semibold text-sm text-ink">{cancelLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              onPress={onConfirm}
              className="min-h-12 flex-1 items-center justify-center rounded-2xl px-3"
              style={{ backgroundColor: isDestructive ? Colors.light.bad : Colors.light.tint }}>
              <Text className="font-inter-semibold text-sm text-white">{confirmLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
