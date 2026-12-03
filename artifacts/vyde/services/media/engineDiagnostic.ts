import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';

export interface EngineResolution {
  planId: string;
  title: string;
  elapsedMs: number;
  tokenStage: string;
  tokensGenerated: number;
  sabrAvailable: boolean;
  sabrPlayable: boolean;
  options: Array<{ index: number; label: string; paired: boolean }>;
  subtitles: Array<{ index: number; label: string; automatic: boolean }>;
}
interface NativeDiagnostic {
  resolveDiagnostic(id: string): Promise<EngineResolution>;
  playDiagnostic(plan: string, option: number, subtitle: number): Promise<void>;
  cancelDiagnostic(): Promise<void>;
}
const native = requireOptionalNativeModule<NativeDiagnostic>('VydeMedia');
export function diagnosticAvailable(): boolean { return Constants.expoConfig?.extra?.engineDiagnostic === true && !!native?.resolveDiagnostic; }
export function diagnosticVideoId(value: string): string {
  const text = value.trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:') throw new Error();
    const id = url.hostname === 'youtu.be' ? url.pathname.slice(1)
      : ['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname) ? url.searchParams.get('v') : null;
    if (id && /^[\w-]{11}$/.test(id)) return id;
  } catch { /* Surface one clear input error. */ }
  throw new Error('Enter a YouTube watch link or an 11-character video ID.');
}
export async function resolveDiagnostic(value: string): Promise<EngineResolution> {
  if (!diagnosticAvailable()) throw new Error('Install the separate Vyde Engine Diagnostic APK.');
  return native!.resolveDiagnostic(diagnosticVideoId(value));
}
export async function playDiagnostic(plan: string, option: number, subtitle: number): Promise<void> {
  if (!diagnosticAvailable()) throw new Error('The diagnostic engine is unavailable in this build.');
  return native!.playDiagnostic(plan, option, subtitle);
}
export async function cancelDiagnostic(): Promise<void> { if (diagnosticAvailable()) await native!.cancelDiagnostic(); }
