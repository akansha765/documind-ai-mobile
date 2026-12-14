import { StyleSheet, Text, View } from 'react-native';
import type { Source } from '../lib/types';
import { colors, radius, shadow } from '../theme';
import { CitationBadge } from './AnswerText';

export function SourceCard({ source, cited, highlighted }: { source: Source; cited: boolean; highlighted: boolean }) {
  return (
    <View style={[styles.card, highlighted && styles.highlighted, !cited && styles.uncited]}>
      <View style={styles.header}>
        <CitationBadge n={source.n} />
        <View style={styles.titleBox}>
          <Text style={styles.title} numberOfLines={1}>
            {source.documentTitle}
          </Text>
          <Text style={styles.meta}>
            Page {source.page}
            {source.matchedBy.length ? ` · ${source.matchedBy.join(' + ')} match` : ''}
          </Text>
        </View>
      </View>
      <Text style={styles.snippet} numberOfLines={4}>
        {source.snippet.replace(/^#+\s*/gm, '')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
    ...shadow,
  },
  highlighted: { borderColor: colors.accent, borderWidth: 2 },
  uncited: { opacity: 0.75 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleBox: { flex: 1 },
  title: { color: colors.text, fontWeight: '700', fontSize: 14 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  snippet: { color: '#374151', fontSize: 13, lineHeight: 19 },
});
