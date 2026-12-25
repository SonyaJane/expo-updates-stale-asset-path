import { useState } from 'react';
import { Button, ScrollView, StyleSheet, Text } from 'react-native';
import { Asset } from 'expo-asset';
import * as Updates from 'expo-updates';

// Tag `binary-a`: the file is at ./assets/a/sample.ttf (res/raw/assets_a_sample.ttf).
// Tag `binary-b`: the same file, same bytes, moved to ./assets/b/sample.ttf (res/raw/assets_b_sample.ttf).
const asset = Asset.fromModule(require('./assets/b/sample.ttf'));

// What JS was given for this asset before anything is loaded.
const uriAtStartup = asset.uri;

export default function App() {
  const [result, setResult] = useState('not loaded yet');

  const load = async () => {
    try {
      await asset.downloadAsync();
      setResult(`OK\n${asset.localUri}`);
    } catch (error) {
      setResult(`FAILED\n${error.message}`);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>BINARY B</Text>
      <Text style={styles.label}>expo-updates</Text>
      <Text style={styles.value}>
        enabled: {String(Updates.isEnabled)}, embedded launch: {String(Updates.isEmbeddedLaunch)}
      </Text>
      <Text style={styles.label}>asset hash (the expo-updates asset key)</Text>
      <Text style={styles.value}>{asset.hash}</Text>
      <Text style={styles.label}>asset.uri at startup</Text>
      <Text style={styles.value} testID="uri">{uriAtStartup}</Text>
      <Button title="asset.downloadAsync()" onPress={load} />
      <Text style={styles.label}>result</Text>
      <Text style={styles.value} testID="result">{result}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 8, backgroundColor: '#fff' },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 12 },
  label: { fontSize: 14, color: '#555', marginTop: 12 },
  value: { fontSize: 16, color: '#000' },
});
