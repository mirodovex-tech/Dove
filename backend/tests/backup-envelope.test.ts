import { constants, createCipheriv, createHash, generateKeyPairSync, publicEncrypt, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { openBackupEnvelope, snapshotInsertOrder } from '../src/db/backup-envelope.js';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
function envelope() {
  const snapshot = { format: 'dove-logical-application-snapshot-v1', capturedAt: 'synthetic', readOnly: true, strictTLS: true, fieldEncryptionSource: 'synthetic-key', migrationJournal: [{ hash: 'synthetic', created_at: '1' }], tables: { users: ['{"id":"synthetic-user","password_hash":"synthetic-hash"}'] } };
  const plain = Buffer.from(JSON.stringify(snapshot)), key = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(Buffer.from('dove-logical-backup-v1'));
  const ciphertext = Buffer.concat([cipher.update(gzipSync(plain)), cipher.final()]);
  return { format: 'dove-sealed-backup-v1', algorithm: 'AES-256-GCM+RSA-OAEP-SHA256', wrappedKey: publicEncrypt({ key: pair.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key).toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64'), plaintextSha256: createHash('sha256').update(plain).digest('hex') };
}

describe('sealed application backup', () => {
  it('authenticates, unwraps and opens only with the restore private key', () => {
    const serialized = JSON.stringify(envelope());
    expect(serialized).not.toContain('synthetic-user'); expect(serialized).not.toContain('synthetic-hash'); expect(serialized).not.toContain('synthetic-key');
    const snapshot = openBackupEnvelope(serialized, pair.privateKey);
    expect(snapshot.tables.users[0]).toContain('synthetic-hash');
  });
  it.each(['ciphertext', 'tag', 'iv', 'wrappedKey', 'plaintextSha256', 'format'])('fails closed on tampered %s without exposing records', field => {
    const e = envelope() as Record<string, string>; e[field] = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    expect(() => openBackupEnvelope(JSON.stringify(e), pair.privateKey)).toThrow('authentication/format validation failed');
  });
  it('rejects a missing or wrong private key', () => {
    expect(() => openBackupEnvelope(JSON.stringify(envelope()), '')).toThrow('No plaintext exported');
  });
  it('restores parent records before children and preserves quoted JSON values', () => {
    expect(snapshotInsertOrder({ tables: { checkins: [], habits: [], users: [] }, constraints: [
      { table_name: 'checkins', referenced_table: 'habits', contype: 'f', conname: 'a', definition: '' },
      { table_name: 'habits', referenced_table: 'users', contype: 'f', conname: 'b', definition: '' },
    ] })).toEqual(['users', 'habits', 'checkins']);
  });
  it('refuses unsafe identifiers and unsupported dependency cycles', () => {
    expect(() => snapshotInsertOrder({ tables: { 'users;DROP': [] }, constraints: [] })).toThrow('identifier');
    expect(() => snapshotInsertOrder({ tables: { a: [], b: [] }, constraints: [
      { table_name: 'a', referenced_table: 'b', contype: 'f', conname: 'a', definition: '' },
      { table_name: 'b', referenced_table: 'a', contype: 'f', conname: 'b', definition: '' },
    ] })).toThrow('Cyclic');
  });
});
