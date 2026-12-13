import { constants, createDecipheriv, createHash, privateDecrypt } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

export type BackupSnapshot = {
  format: 'dove-logical-application-snapshot-v1'; capturedAt: string; readOnly: boolean; strictTLS: boolean;
  fieldEncryptionSource: string;
  migrationJournal: { hash: string; created_at: string }[];
  columns: Record<string, unknown>[];
  constraints: { table_name: string; referenced_table: string | null; contype: string; conname: string; definition: string }[];
  omittedRegenerableTables: Record<string, { rows: number; reason: string }>;
  tables: Record<string, string[]>;
};

/** Returns plaintext in process memory only. Callers must not log/write it. */
export function openBackupEnvelope(serialized: string, privateKey: string): BackupSnapshot {
  try {
    const e = JSON.parse(serialized);
    if (e.format !== 'dove-sealed-backup-v1' || e.algorithm !== 'AES-256-GCM+RSA-OAEP-SHA256') throw new Error();
    const key = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(e.wrappedKey, 'base64'));
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(e.iv, 'base64'));
      decipher.setAAD(Buffer.from('dove-logical-backup-v1')); decipher.setAuthTag(Buffer.from(e.tag, 'base64'));
      const plain = gunzipSync(Buffer.concat([decipher.update(Buffer.from(e.ciphertext, 'base64')), decipher.final()]), { maxOutputLength: 8_000_000 });
      try {
        if (createHash('sha256').update(plain).digest('hex') !== e.plaintextSha256) throw new Error();
        const snapshot = JSON.parse(plain.toString()) as BackupSnapshot;
        if (snapshot.format !== 'dove-logical-application-snapshot-v1' || !snapshot.readOnly || !snapshot.strictTLS || !snapshot.fieldEncryptionSource || !snapshot.tables || !snapshot.migrationJournal?.length) throw new Error();
        return snapshot;
      } finally { plain.fill(0); }
    } finally { key.fill(0); }
  } catch { throw new Error('Backup authentication/format validation failed. No plaintext exported.'); }
}

export function snapshotInsertOrder(snapshot: Pick<BackupSnapshot, 'tables' | 'constraints'>): string[] {
  const remaining = new Set(Object.keys(snapshot.tables));
  if ([...remaining].some(t => !/^[a-z_]+$/.test(t))) throw new Error('Invalid snapshot table identifier.');
  const output: string[] = [];
  while (remaining.size) {
    const ready = [...remaining].filter(t => !snapshot.constraints.some(c => c.contype === 'f' && c.table_name === t && c.referenced_table !== t && c.referenced_table && remaining.has(c.referenced_table)));
    if (!ready.length) throw new Error('Cyclic foreign keys require a separately reviewed restore.');
    for (const t of ready.sort()) { output.push(t); remaining.delete(t); }
  }
  return output;
}
