import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const OPTIONS = [
  { value: 'auto', label: 'Auto Stage', icon: 'sparkles-outline' },
  { value: 'gallery', label: 'Gallery', icon: 'grid-outline' },
  { value: 'self-focus', label: 'Self Focus', icon: 'person-circle-outline' },
  { value: 'split-horizontal', label: 'Split L/R', icon: 'tablet-landscape-outline' },
  { value: 'split-vertical', label: 'Split T/B', icon: 'tablet-portrait-outline' },
];

export default function GroupVideoLayoutPicker({
  value,
  onChange,
  width = 390,
  colors,
  typography,
  floatingSelfView = true,
  onToggleFloatingSelfView,
  onSwap,
}) {
  const options = width >= 760
    ? [OPTIONS[0], OPTIONS[1], { value: 'sidebar', label: 'Sidebar', icon: 'albums-outline' }, ...OPTIONS.slice(2)]
    : OPTIONS;

  return (
    <View style={{ width: '100%', gap: 7, paddingHorizontal: 10, paddingVertical: 5 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center', gap: 7 }}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              accessibilityRole="button"
              accessibilityLabel={`${option.label} video layout`}
              accessibilityState={{ selected }}
              style={({ pressed }) => ({
                minHeight: 40,
                paddingHorizontal: 11,
                borderRadius: 13,
                borderWidth: 1,
                borderColor: selected ? colors.primary : colors.border,
                backgroundColor: selected ? colors.primary : colors.surfaceAlt,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                opacity: pressed ? 0.78 : 1,
              })}
            >
              <Ionicons name={option.icon} size={15} color={selected ? colors.onPrimary : colors.textSecondary} />
              <Text style={[typography?.caption, { color: selected ? colors.onPrimary : colors.textPrimary, fontWeight: selected ? '800' : '700' }]}>{option.label}</Text>
            </Pressable>
          );
        })}
        {value.startsWith('split-') && onSwap ? (
          <Pressable
            onPress={onSwap}
            accessibilityRole="button"
            accessibilityLabel="Swap the two split video views"
            style={({ pressed }) => ({
              minHeight: 40, paddingHorizontal: 11, borderRadius: 13, borderWidth: 1,
              borderColor: colors.border, backgroundColor: colors.surfaceAlt,
              flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.78 : 1,
            })}
          >
            <Ionicons name="swap-horizontal-outline" size={15} color={colors.textPrimary} />
            <Text style={[typography?.caption, { color: colors.textPrimary, fontWeight: '700' }]}>Swap views</Text>
          </Pressable>
        ) : null}
        {['auto', 'gallery', 'sidebar'].includes(value) && onToggleFloatingSelfView ? (
          <Pressable
            onPress={onToggleFloatingSelfView}
            accessibilityRole="button"
            accessibilityLabel={floatingSelfView ? 'Hide floating self view' : 'Show floating self view'}
            accessibilityState={{ selected: floatingSelfView }}
            style={({ pressed }) => ({
              minHeight: 40, paddingHorizontal: 11, borderRadius: 13, borderWidth: 1,
              borderColor: floatingSelfView ? colors.accent || colors.primary : colors.border,
              backgroundColor: floatingSelfView ? colors.surface : colors.surfaceAlt,
              flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.78 : 1,
            })}
          >
            <Ionicons name="picture-in-picture" size={15} color={colors.textPrimary} />
            <Text style={[typography?.caption, { color: colors.textPrimary, fontWeight: '700' }]}>Float me</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}
