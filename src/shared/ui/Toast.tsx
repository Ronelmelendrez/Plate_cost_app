import { SymbolView } from 'expo-symbols';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors } from '@shared/theme';

export type ToastVariant = 'success' | 'error' | 'info';

interface ShowToastOptions {
  variant?: ToastVariant;
  /** Auto-dismiss delay in ms. Defaults: 3s, or 5s for errors. */
  duration?: number;
}

interface ToastContextValue {
  showToast: (message: string, options?: ShowToastOptions) => void;
  showSuccess: (message: string) => void;
  showError: (message: string) => void;
  showInfo: (message: string) => void;
  hideToast: () => void;
}

interface ActiveToast {
  id: number;
  message: string;
  variant: ToastVariant;
  duration: number;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<
  ToastVariant,
  { background: string; iconColor: string; icon: Parameters<typeof SymbolView>[0]['name'] }
> = {
  success: {
    background: Colors.light.goodSoft,
    iconColor: Colors.light.good,
    icon: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  },
  error: {
    background: Colors.light.badSoft,
    iconColor: Colors.light.bad,
    icon: { ios: 'exclamationmark.circle.fill', android: 'error', web: 'error' },
  },
  info: {
    background: Colors.light.brandSoft,
    iconColor: Colors.light.tint,
    icon: { ios: 'info.circle.fill', android: 'info', web: 'info' },
  },
};

function ToastCard({
  toast,
  dismissLabel,
  onDismiss,
}: {
  toast: ActiveToast;
  dismissLabel: string;
  onDismiss: () => void;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(12));
  const variant = VARIANT_STYLES[toast.variant];

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [opacity, translateY]);

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      <View
        accessibilityLiveRegion={toast.variant === 'error' ? 'assertive' : 'polite'}
        className="min-h-12 flex-row items-center gap-3 rounded-2xl border border-line px-3.5 py-2 shadow-sm"
        style={{ backgroundColor: variant.background }}>
        <SymbolView name={variant.icon} tintColor={variant.iconColor} size={22} />
        <Text className="min-w-0 flex-1 font-inter-semibold text-[14px] leading-[18px] text-ink">
          {toast.message}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={dismissLabel}
          hitSlop={8}
          onPress={onDismiss}
          className="min-h-11 min-w-11 items-center justify-center">
          <SymbolView
            name={{ ios: 'xmark', android: 'close', web: 'close' }}
            tintColor={Colors.light.tabIconDefault}
            size={16}
          />
        </Pressable>
      </View>
    </Animated.View>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const nextId = useRef(0);

  const hideToast = useCallback(() => setToast(null), []);

  const showToast = useCallback((message: string, options?: ShowToastOptions) => {
    const variant = options?.variant ?? 'info';
    nextId.current += 1;
    setToast({
      id: nextId.current,
      message,
      variant,
      duration: options?.duration ?? (variant === 'error' ? 5000 : 3000),
    });
  }, []);

  const showSuccess = useCallback(
    (message: string) => showToast(message, { variant: 'success' }),
    [showToast],
  );
  const showError = useCallback(
    (message: string) => showToast(message, { variant: 'error' }),
    [showToast],
  );
  const showInfo = useCallback(
    (message: string) => showToast(message, { variant: 'info' }),
    [showToast],
  );

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => setToast(null), toast.duration);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={{ showToast, showSuccess, showError, showInfo, hideToast }}>
      {children}
      {toast ? (
        <View
          pointerEvents="box-none"
          className="absolute left-4 right-4"
          style={{ bottom: insets.bottom + 84 }}>
          <ToastCard
            key={toast.id}
            toast={toast}
            dismissLabel={t('common.dismissToast')}
            onDismiss={hideToast}
          />
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider.');
  }
  return context;
}
