import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { listAllCategories } from '@/db/categories';
import { getAllSettings } from '@/db/settings';
import { listTransactions } from '@/db/transactions';
import type { DB } from '@/db/types';
import { buildBackup } from '@/lib/backup';
import { buildCsv } from '@/lib/csv';
import { todayString } from '@/lib/dates';
import { toCsvRows } from '@/lib/exportData';

async function writeAndShare(fileName: string, contents: string, mimeType: string): Promise<void> {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  await file.write(contents);

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('当前设备不支持系统分享');
  }
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: fileName });
}

export async function shareCsv(db: DB): Promise<void> {
  const rows = await listTransactions(db, {});
  const csv = buildCsv(toCsvRows(rows));
  await writeAndShare(`记账-全部-${todayString()}.csv`, csv, 'text/csv');
}

export async function shareBackup(db: DB): Promise<void> {
  const [categories, transactions, settings] = await Promise.all([
    listAllCategories(db),
    listTransactions(db, {}),
    getAllSettings(db),
  ]);
  const data = buildBackup({
    categories,
    transactions,
    settings,
    exportedAt: new Date().toISOString(),
  });
  await writeAndShare(`记账备份-${todayString()}.json`, JSON.stringify(data, null, 2), 'application/json');
}

export async function pickBackupFile(): Promise<{ fileName: string; text: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/json',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || result.assets.length === 0) return null;

  const asset = result.assets[0];
  const text = await new File(asset.uri).text();
  return { fileName: asset.name ?? '备份文件', text };
}
