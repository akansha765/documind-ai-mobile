import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatBytes } from '../lib/askReducer';
import type { DocumentRecord } from '../lib/types';
import { colors, radius, shadow } from '../theme';

const ICON: Record<string, string> = { 'application/pdf': 'PDF', 'text/markdown': 'MD', 'text/plain': 'TXT' };

export function DocumentCard({ doc, onDelete }: { doc: DocumentRecord; onDelete: () => void }) {
  const status =
    doc.status === 'ready'
      ? { label: 'Ready', fg: colors.success, bg: colors.successSoft }
      : doc.status === 'processing'
        ? { label: 'Indexing…', fg: colors.warning, bg: colors.warningSoft }
        : { label: 'Failed', fg: colors.danger, bg: colors.dangerSoft };

  return (
    <View style={styles.card}>
      <View style={styles.icon}>
        <Text style={styles.iconText}>{ICON[doc.mimeType] ?? 'DOC'}</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {doc.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {doc.status === 'ready'
            ? `${doc.pages} page${doc.pages === 1 ? '' : 's'} · ${doc.chunkCount} passage${doc.chunkCount === 1 ? '' : 's'} · ${formatBytes(doc.byteSize)}`
            : doc.status === 'failed'
              ? doc.error ?? 'Could not read this file'
              : `${formatBytes(doc.byteSize)} · extracting and embedding`}
        </Text>
      </View>
      <View style={[styles.status, { backgroundColor: status.bg }]}>
        {doc.status === 'processing' ? <ActivityIndicator size="small" color={status.fg} /> : null}
        <Text style={[styles.statusText, { color: status.fg }]}>{status.label}</Text>
      </View>
      <Pressable onPress={onDelete} hitSlop={10} accessibilityLabel={`Delete ${doc.title}`}>
        <Text style={styles.delete}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { color: colors.accent, fontWeight: '800', fontSize: 11 },
  body: { flex: 1 },
  title: { color: colors.text, fontWeight: '700', fontSize: 15 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill },
  statusText: { fontSize: 11, fontWeight: '700' },
  delete: { color: colors.textMuted, fontSize: 14, paddingHorizontal: 4 },
});
