import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AnswerText } from '../components/AnswerText';
import { ScopeChips } from '../components/ScopeChips';
import { SourceCard } from '../components/SourceCard';
import { useAsk } from '../hooks/useAsk';
import { documentsInSources } from '../lib/askReducer';
import type { DocumentRecord } from '../lib/types';
import { colors, radius, shadow } from '../theme';

const SUGGESTIONS = [
  'How many leave days do I get and what is the hotel limit?',
  'Summarise the remote work rules',
  'What are the deadlines for expense claims?',
];

export function AskScreen({ documents }: { documents: DocumentRecord[] }) {
  const { state, ask, stop } = useAsk();
  const [draft, setDraft] = useState('');
  const [scope, setScope] = useState<string[]>([]);
  const [highlight, setHighlight] = useState<number | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const sourceY = useRef<Record<number, number>>({});
  const busy = state.status === 'searching' || state.status === 'answering';
  const readyCount = documents.filter((d) => d.status === 'ready').length;

  const submit = (q = draft) => {
    if (!q.trim() || busy) return;
    setHighlight(null);
    void ask(q, scope);
  };

  const jumpTo = (n: number) => {
    setHighlight(n);
    const y = sourceY.current[n];
    if (y !== undefined) scroll.current?.scrollTo({ y: y - 12, animated: true });
  };

  const usedDocs = documentsInSources(state.sources);

  return (
    <View style={styles.flex}>
      <ScopeChips documents={documents} selected={scope} onChange={setScope} />

      <ScrollView ref={scroll} style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {state.status === 'idle' ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Ask your whole library</Text>
            <Text style={styles.emptyText}>
              DocuMind searches every document at once, combining meaning-based and keyword search, and answers with
              page-level citations.
            </Text>
            {readyCount === 0 ? (
              <Text style={styles.hint}>Add documents in the Library tab first.</Text>
            ) : (
              SUGGESTIONS.map((s) => (
                <Pressable key={s} style={styles.suggestion} onPress={() => { setDraft(s); submit(s); }}>
                  <Text style={styles.suggestionText}>{s}</Text>
                </Pressable>
              ))
            )}
          </View>
        ) : (
          <>
            <Text style={styles.question}>{state.question}</Text>

            {state.status === 'searching' ? (
              <View style={styles.row}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.muted}>Searching {scope.length || readyCount} documents…</Text>
              </View>
            ) : null}

            {usedDocs.length ? (
              <Text style={styles.muted}>
                Found {state.sources.length} passages in {usedDocs.length} document{usedDocs.length === 1 ? '' : 's'}:{' '}
                {usedDocs.map((d) => d.title).join(', ')}
              </Text>
            ) : null}

            {state.answer ? (
              <View style={styles.answerCard}>
                <AnswerText answer={state.answer} streaming={state.status === 'answering'} onCitationPress={jumpTo} />
                {state.timings && state.timings.totalMs > 0 ? (
                  <Text style={styles.timing}>
                    retrieval {state.timings.retrievalMs} ms · first token {state.timings.firstTokenMs ?? '–'} ms · total{' '}
                    {state.timings.totalMs} ms
                  </Text>
                ) : null}
              </View>
            ) : null}

            {state.error ? <Text style={styles.error}>{state.error}</Text> : null}

            {state.sources.length ? <Text style={styles.section}>Sources</Text> : null}
            {state.sources.map((s) => (
              <View key={s.n} onLayout={(e) => (sourceY.current[s.n] = e.nativeEvent.layout.y)}>
                <SourceCard source={s} cited={state.status !== 'done' || state.cited.includes(s.n)} highlighted={highlight === s.n} />
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <View style={styles.inputBar}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={readyCount ? 'Ask across your documents…' : 'Upload a document to start'}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          returnKeyType="search"
          onSubmitEditing={() => submit()}
          editable={readyCount > 0}
          multiline
          blurOnSubmit
        />
        <Pressable
          onPress={busy ? stop : () => submit()}
          disabled={!busy && (!draft.trim() || readyCount === 0)}
          style={[styles.send, !busy && (!draft.trim() || readyCount === 0) && styles.sendDisabled]}
          accessibilityLabel={busy ? 'Stop' : 'Ask'}
        >
          <Text style={styles.sendText}>{busy ? 'Stop' : 'Ask'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 24 },
  empty: { paddingTop: 40, gap: 12 },
  emptyTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  emptyText: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  hint: { color: colors.accent, fontWeight: '600', marginTop: 8 },
  suggestion: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  suggestionText: { color: colors.text, fontSize: 14 },
  question: { color: colors.text, fontSize: 20, fontWeight: '800', lineHeight: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  muted: { color: colors.textMuted, fontSize: 13 },
  answerCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 16, gap: 10, ...shadow },
  timing: { color: colors.textMuted, fontSize: 11 },
  error: { color: colors.danger, fontSize: 14 },
  section: { color: colors.textMuted, fontWeight: '800', fontSize: 12, letterSpacing: 1, marginTop: 4 },
  inputBar: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    alignItems: 'flex-end',
  },
  input: {
    flex: 1,
    maxHeight: 110,
    minHeight: 44,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: colors.text,
  },
  send: { backgroundColor: colors.accent, borderRadius: radius.md, paddingHorizontal: 18, height: 44, justifyContent: 'center' },
  sendDisabled: { opacity: 0.4 },
  sendText: { color: '#fff', fontWeight: '800' },
});
