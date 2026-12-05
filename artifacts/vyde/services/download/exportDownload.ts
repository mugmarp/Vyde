import * as Sharing from 'expo-sharing';
import * as Downloads from './downloadManager';
import { storedDownloadFileName } from '@/domain/download';

interface ExportableDownload {
  videoId: string; fileName?: string; format: 'mp4' | 'audio'; status: string;
  uri?: string; title: string; mimeType?: string;
}

/** Recheck the provider's current completion after every asynchronous preparation step. */
export async function exportCompletedDownload(getCurrent: () => ExportableDownload | undefined): Promise<void> {
  const selected = getCurrent();
  if (!selected || selected.status !== 'completed' || !selected.uri?.startsWith('file:///')) {
    throw new Error('This completed download is no longer available. Reopen Library and retry.');
  }
  const assertCurrent = () => {
    if (getCurrent() !== selected) throw new Error('The download changed or is being removed. Export was cancelled.');
  };
  let available: boolean;
  try { available = await Sharing.isAvailableAsync(); }
  catch { throw new Error('Sharing could not be opened. Please retry.'); }
  assertCurrent();
  if (!available) throw new Error('Sharing is unavailable on this device.');
  const name = storedDownloadFileName(selected);
  let file: Awaited<ReturnType<typeof Downloads.inspectDownload>>;
  try { file = await Downloads.inspectDownload(name); }
  catch { throw new Error('The offline file could not be verified. Reopen Library and retry.'); }
  assertCurrent();
  if (!file.exists || !file.size || file.size <= 0 || (file.uri ?? Downloads.localUri(name)) !== selected.uri) {
    throw new Error('The offline file is missing or changed. Download it again before exporting.');
  }
  const extension = name.split('.').pop();
  const mime = selected.mimeType ?? ({ m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', webm: 'audio/webm', mp4: 'video/mp4' } as Record<string, string>)[extension ?? ''];
  try {
    await Sharing.shareAsync(selected.uri, { mimeType: mime, dialogTitle: `Export ${selected.title}` });
  } catch { throw new Error('The file could not be shared. Your offline download is retained; please retry.'); }
}
