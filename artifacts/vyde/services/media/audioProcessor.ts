import { requireOptionalNativeModule } from 'expo';

interface AudioProcessor {
  extractAudio(inputUri: string, outputUri: string): Promise<{ sizeBytes: number; mimeType: string }>;
}
const processor = requireOptionalNativeModule<AudioProcessor>('VydeMedia');

export function canExtractAudio(): boolean {
  return processor !== null;
}

/** Writes a real single-track M4A; never relabels the input MP4 as audio. */
export async function extractAudio(inputUri: string, outputUri: string): Promise<void> {
  if (!processor) throw new Error('Audio processing requires a Vyde Android build.');
  const result = await processor.extractAudio(inputUri, outputUri);
  if (result.mimeType !== 'audio/mp4' || !Number.isSafeInteger(result.sizeBytes) || result.sizeBytes <= 0) {
    throw new Error('Processed audio failed validation.');
  }
}
