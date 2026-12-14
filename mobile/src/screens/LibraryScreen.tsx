import * as DocumentPicker from 'expo-document-picker';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { DocumentCard } from '../components/DocumentCard';
import type { useLibrary } from '../hooks/useLibrary';
import { colors, radius } from '../theme';

type Library = ReturnType<typeof useLibrary>;

const TYPES = ['application/pdf', 'text/plain', 'text/markdown', 'text/x-markdown'];

export function LibraryScreen({ library }: { library: Library }) {
  const { documents, loading, error, uploading, refresh, upload, remove } = library;

  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: TYPES, copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    await upload({ uri: a.uri, name: a.name, mimeType: a.mimeType, file: a.file });
  };

  const ready = documents.filter((d) => d.status === 'ready');
  const passages = ready.reduce((n, d) => n + d.chunkCount, 0);

  return (
    <View style={styles.flex}>
      <View style={styles.summary}>
        <Text style={styles.summaryText}>
          {ready.length} document{ready.length === 1 ? '' : 's'} · {passages} searchable passages
        </Text>
        <Pressable onPress={pick} disabled={uploading} style={[styles.upload, uploading && { opacity: 0.6 }]}>
          {uploading ? <ActivityIndicator color="#fff" /> : <Text style={styles.uploadText}>＋ Upload</Text>}
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={documents}
        keyExtractor={(d) => d.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
        renderItem={({ item }) => <DocumentCard doc={item} onDelete={() => void remove(item.id)} />}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Your library is empty</Text>
              <Text style={styles.emptyText}>Upload PDFs, text or Markdown files. Each one is split into passages, embedded and indexed for search.</Text>
            </View>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  summaryText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  upload: { backgroundColor: colors.accent, paddingHorizontal: 16, height: 38, borderRadius: radius.pill, justifyContent: 'center' },
  uploadText: { color: '#fff', fontWeight: '800' },
  error: { color: colors.danger, paddingHorizontal: 16, paddingBottom: 6 },
  list: { padding: 16, gap: 10, flexGrow: 1 },
  empty: { paddingTop: 60, alignItems: 'center', gap: 8, paddingHorizontal: 24 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  emptyText: { color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
});
