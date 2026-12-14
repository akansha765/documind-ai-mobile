import { Pressable, StyleSheet, Text } from 'react-native';
import { splitCitations } from '../lib/askReducer';
import { colors } from '../theme';

interface Props {
  answer: string;
  streaming: boolean;
  onCitationPress: (n: number) => void;
}

/** Renders the answer with tappable [n] citation chips that jump to the matching source. */
export function AnswerText({ answer, streaming, onCitationPress }: Props) {
  return (
    <Text style={styles.answer} selectable>
      {splitCitations(answer).map((seg, i) =>
        seg.kind === 'text' ? (
          <Text key={i}>{seg.text}</Text>
        ) : (
          <Text key={i} onPress={() => onCitationPress(seg.n)} style={styles.cite} accessibilityRole="link" accessibilityLabel={`Source ${seg.n}`}>
            {` ${seg.n} `}
          </Text>
        ),
      )}
      {streaming ? <Text style={styles.cursor}> ▍</Text> : null}
    </Text>
  );
}

export function CitationBadge({ n, onPress }: { n: number; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.badge} accessibilityLabel={`Source ${n}`}>
      <Text style={styles.badgeText}>{n}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  answer: { color: colors.text, fontSize: 16, lineHeight: 24 },
  cite: {
    color: colors.accent,
    backgroundColor: colors.accentSoft,
    fontSize: 12,
    fontWeight: '700',
  },
  cursor: { color: colors.accent },
  badge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
