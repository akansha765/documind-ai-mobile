import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import type { DocumentRecord } from '../lib/types';
import { colors, radius } from '../theme';

interface Props {
  documents: DocumentRecord[];
  selected: string[];
  onChange: (ids: string[]) => void;
}

/** "All documents" or a hand-picked subset to search in. */
export function ScopeChips({ documents, selected, onChange }: Props) {
  const ready = documents.filter((d) => d.status === 'ready');
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
      <Chip label={`All documents (${ready.length})`} active={selected.length === 0} onPress={() => onChange([])} />
      {ready.map((d) => (
        <Chip key={d.id} label={d.title} active={selected.includes(d.id)} onPress={() => toggle(d.id)} />
      ))}
    </ScrollView>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]} accessibilityState={{ selected: active }}>
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // A horizontal ScrollView grows to fill its parent's height unless told not to.
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: { gap: 8, paddingHorizontal: 16, paddingVertical: 4, alignItems: 'center' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 220,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
});
