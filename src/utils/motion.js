import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

// Shared motion preference for brand and interaction animations. Keep every
// nonessential motion effect responsive to the OS-level "reduce motion" setting.
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((value) => mounted && setReduced(Boolean(value)))
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value) =>
      setReduced(Boolean(value))
    );

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  return reduced;
}
