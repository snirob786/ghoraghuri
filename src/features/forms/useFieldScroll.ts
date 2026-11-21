import { useRef } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';
import { space } from '../../theme/tokens';

/** Remembers where each field sits in a ScrollView so Save can scroll to the first missing one. */
export function useFieldScroll<K extends string>() {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const positions = useRef<Partial<Record<K, number>>>({});
  return {
    scrollRef,
    at: (key: K) => (e: LayoutChangeEvent) => {
      positions.current[key] = e.nativeEvent.layout.y;
    },
    scrollTo: (key: K) => {
      const y = positions.current[key];
      if (y !== undefined) scrollRef.current?.scrollTo?.({ y: Math.max(0, y - space.xl), animated: true });
    },
  };
}
