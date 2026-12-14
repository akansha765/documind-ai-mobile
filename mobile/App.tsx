import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useLibrary } from './src/hooks/useLibrary';
import { AskScreen } from './src/screens/AskScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { colors, radius } from './src/theme';

type Tab = 'ask' | 'library';

function Main() {
  const [tab, setTab] = useState<Tab>('ask');
  const library = useLibrary();
  const processing = library.documents.filter((d) => d.status === 'processing').length;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>DocuMind</Text>
          <Text style={styles.tagline}>Answers from your documents, with sources</Text>
        </View>
      </View>
      <View style={styles.tabs}>
        {(['ask', 'library'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {t === 'ask' ? 'Ask' : `Library${processing ? ` · ${processing} indexing` : ''}`}
            </Text>
          </Pressable>
        ))}
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {tab === 'ask' ? <AskScreen documents={library.documents} /> : <LibraryScreen library={library} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  brand: { color: colors.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  tagline: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  tabs: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 8, backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, padding: 4 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: radius.pill },
  tabActive: { backgroundColor: colors.surface },
  tabText: { color: colors.textMuted, fontWeight: '700', fontSize: 14 },
  tabTextActive: { color: colors.text },
});
