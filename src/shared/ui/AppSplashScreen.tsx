import { useEffect, useState } from 'react';
import { Animated, Image, StyleSheet, useWindowDimensions } from 'react-native';

import palette from '@shared/theme/palette.json';

// Mirrors the native splash configured in app.json (expo-splash-screen plugin):
// brand background, centered logo, imageWidth 360, resizeMode "contain".
const splashIcon = require('../../../assets/images/splash-icon.png');

interface AppSplashScreenProps {
  /** Keep the splash on screen until fonts and the database are ready. */
  visible: boolean;
}

/**
 * In-app splash screen. Expo Go cannot render the native splash screen
 * (SDK 52+), so this gives the same branded launch experience in Expo Go
 * while the app finishes loading. It fades out when `visible` flips to false
 * and stays mounted (transparent, non-interactive) so no extra state is needed.
 */
export function AppSplashScreen({ visible }: AppSplashScreenProps) {
  const [opacity] = useState(() => new Animated.Value(1));
  const { width } = useWindowDimensions();

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: visible ? 0 : 300,
      useNativeDriver: true,
    }).start();
  }, [visible, opacity]);

  const logoSize = Math.min(360, width * 0.8);

  return (
    <Animated.View
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
      pointerEvents={visible ? 'box-only' : 'none'}
      style={[StyleSheet.absoluteFill, styles.container, { opacity }]}>
      <Image
        source={splashIcon}
        resizeMode="contain"
        style={{ width: logoSize, height: logoSize }}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.brand,
  },
});
