import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function ToggleRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  const accent = useAccent();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={styles.toggle}>
      <ThemedText style={styles.toggleLabel}>{label}</ThemedText>
      <View style={[styles.track, { backgroundColor: value ? accent.color : theme.backgroundSelected }]}>
        <View style={[styles.knob, value && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (value: number) => string;
}) {
  const theme = useTheme();
  const shown = format ? format(value) : String(value);
  return (
    <View style={styles.stepper}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={styles.stepperRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label}`}
          disabled={value <= min}
          onPress={() => onChange(Math.max(min, Math.round((value - step) * 100) / 100))}
          style={[styles.stepButton, { borderColor: theme.backgroundSelected }, value <= min && styles.disabled]}>
          <Text style={[styles.stepIcon, { color: theme.text }]}>−</Text>
        </Pressable>
        <Text style={[styles.stepValue, { color: theme.text }]}>{shown}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label}`}
          disabled={value >= max}
          onPress={() => onChange(Math.min(max, Math.round((value + step) * 100) / 100))}
          style={[styles.stepButton, { borderColor: theme.backgroundSelected }, value >= max && styles.disabled]}>
          <Text style={[styles.stepIcon, { color: theme.text }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string; detail?: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  const accent = useAccent();
  return (
    <View style={styles.chips}>
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            style={[
              styles.chip,
              { borderColor: selected ? accent.color : theme.backgroundSelected, backgroundColor: selected ? accent.color : theme.backgroundElement },
            ]}>
            <Text style={[styles.chipLabel, { color: selected ? accent.ink : theme.text }]}>{option.label}</Text>
            {option.detail ? (
              <Text style={[styles.chipDetail, { color: selected ? accent.ink : theme.textSecondary }]}>{option.detail}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function LocationChecklist({
  locations,
  selected,
  onChange,
}: {
  locations: { id: string; name: string; itemCode: string; archived: boolean }[];
  selected: string[] | 'all';
  onChange: (selected: string[] | 'all') => void;
}) {
  const theme = useTheme();
  const chosen = selected === 'all' ? locations.map((location) => location.id) : selected;
  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id];
    onChange(next.length === locations.length ? 'all' : next);
  };
  return (
    <View style={styles.list}>
      <View style={styles.listActions}>
        <Pressable accessibilityRole="button" onPress={() => onChange('all')}>
          <Text style={styles.link}>All</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => onChange([])}>
          <Text style={styles.link}>None</Text>
        </Pressable>
      </View>
      {locations.map((location) => {
        const checked = chosen.includes(location.id);
        return (
          <Pressable
            key={location.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            onPress={() => toggle(location.id)}
            style={[styles.checkRow, { borderColor: theme.backgroundSelected }]}>
            <View style={[styles.box, checked && styles.boxOn]}>{checked ? <Text style={styles.tick}>✓</Text> : null}</View>
            <View style={styles.checkCopy}>
              <ThemedText>{location.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Item ID {location.itemCode || '—'}
                {location.archived ? ' · Archived' : ''}
              </ThemedText>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  toggleLabel: {
    flex: 1,
    fontSize: 16,
  },
  track: {
    width: 48,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  knob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  knobOn: {
    alignSelf: 'flex-end',
  },
  stepper: {
    gap: Spacing.one,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepIcon: {
    fontSize: 22,
    lineHeight: 24,
    fontWeight: '600',
  },
  stepValue: {
    minWidth: 72,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.4,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    maxWidth: '100%',
  },
  chipLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  chipDetail: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  list: {
    gap: Spacing.two,
  },
  listActions: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  link: {
    color: '#208AEF',
    fontSize: 15,
    fontWeight: '700',
  },
  checkRow: {
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: {
    backgroundColor: '#208AEF',
  },
  tick: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  checkCopy: {
    flex: 1,
    gap: 2,
  },
});
