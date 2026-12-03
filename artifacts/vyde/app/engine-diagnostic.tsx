import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cancelDiagnostic, diagnosticAvailable, EngineResolution, playDiagnostic, resolveDiagnostic } from '@/services/media/engineDiagnostic';

export default function EngineDiagnosticScreen() {
  const router = useRouter(), insets = useSafeAreaInsets();
  const [input, setInput] = useState('M7lc1UVf-VE');
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EngineResolution | null>(null), [subtitle, setSubtitle] = useState(-1);
  const generation = useRef(0), resolving = useRef(false);
  useEffect(() => () => { generation.current++; void cancelDiagnostic().catch(() => {}); }, []);
  const resolve = async () => {
    if (resolving.current) return;
    resolving.current = true;
    const current = ++generation.current;
    setBusy(true); setError(null); setResult(null); setSubtitle(-1);
    try { const value = await resolveDiagnostic(input); if (generation.current === current) setResult(value); }
    catch (failure) { if (generation.current === current) setError(failure instanceof Error ? failure.message : 'Native resolution failed.'); }
    finally { resolving.current = false; if (generation.current === current) setBusy(false); }
  };
  return <ScrollView style={s.root} contentContainerStyle={{ padding: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 30 }}>
    <TouchableOpacity onPress={() => router.back()}><Text style={s.link}>Back</Text></TouchableOpacity>
    <Text style={s.title}>Media engine diagnostic</Text>
    <Text style={s.text}>Experimental native extractor and WebView challenge provider. This screen keeps the default Vyde engine unchanged. Results contain no stream URLs or tokens.</Text>
    {!diagnosticAvailable() ? <Text style={s.text}>Install the separate diagnostic APK to run this comparison.</Text> : <>
      <TextInput accessibilityLabel="Diagnostic video link" value={input} onChangeText={setInput} autoCapitalize="none" autoCorrect={false} editable={!busy} style={s.input} />
      <TouchableOpacity disabled={busy} style={s.button} onPress={() => { void resolve(); }}><Text style={s.link}>{busy ? 'Resolving…' : 'Resolve using native engine'}</Text></TouchableOpacity>
      {busy && <TouchableOpacity style={s.button} onPress={() => { void cancelDiagnostic().catch(() => setError('Cancellation failed.')); }}><Text style={s.link}>Cancel request</Text></TouchableOpacity>}
      {!!error && <Text selectable style={s.error}>{error}</Text>}
      {result && <>
        <Text style={s.title}>{result.title}</Text>
        <Text style={s.text}>Resolution: {result.elapsedMs} ms · token stage: {result.tokenStage} · generated: {result.tokensGenerated}</Text>
        <Text style={s.text}>SABR returned: {result.sabrAvailable ? 'yes' : 'no'}. SABR transport is not implemented in this prototype.</Text>
        <Text style={s.text}>Captions</Text>
        <TouchableOpacity style={s.button} onPress={() => setSubtitle(-1)}><Text style={s.link}>{subtitle === -1 ? '✓ ' : ''}Off</Text></TouchableOpacity>
        {result.subtitles.map(track => <TouchableOpacity key={track.index} style={s.button} onPress={() => setSubtitle(track.index)}><Text style={s.link}>{subtitle === track.index ? '✓ ' : ''}{track.label}{track.automatic ? ' (automatic)' : ''}</Text></TouchableOpacity>)}
        {!result.options.length && <Text style={s.error}>No supported direct or HLS playback option was returned. Metadata success is not playback success.</Text>}
        {result.options.map(option => <TouchableOpacity key={option.index} style={s.button} onPress={() => { void playDiagnostic(result.planId, option.index, subtitle).catch(() => setError('Native playback could not be opened. Resolve again.')); }}><Text style={s.link}>Play {option.label}</Text></TouchableOpacity>)}
        <Text style={s.text}>Check audible sound, seeking and captions in the native player. Download completion, offline playback and background recovery remain separate tests.</Text>
      </>}
    </>}
  </ScrollView>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: '#050507' }, title: { fontSize: 22, color: '#fff', marginVertical: 18 }, text: { color: '#bbb', lineHeight: 22, marginBottom: 12 }, link: { color: '#ff865f', fontSize: 16 }, input: { borderWidth: 1, borderColor: '#555', color: '#fff', padding: 12, borderRadius: 8 }, button: { padding: 14, backgroundColor: '#161620', borderRadius: 8, marginVertical: 5 }, error: { color: '#ff9e9e', marginVertical: 12 } });
