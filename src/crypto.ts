import * as crypto from 'node:crypto';
import { types } from 'node:util';

/** Accept typed arrays created in the guest VM, including slices with nonzero offsets. */
function bytes(value: unknown): Buffer {
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (types.isAnyArrayBuffer(value)) return Buffer.from(value);
  if (value == null) throw new TypeError('Expected text or binary data.');
  return Buffer.from(String(value), 'utf8');
}

function digest(algorithm: string, value: unknown): string {
  return crypto.createHash(algorithm).update(bytes(value)).digest('hex');
}

function hmac(algorithm: string, key: unknown, data: unknown): string {
  if (!['md5', 'sha256'].includes(algorithm)) throw new Error('Expected md5 or sha256.');
  return crypto.createHmac(algorithm, bytes(key)).update(bytes(data)).digest('hex');
}

const PEM_PATTERN =
  /(-----BEGIN (?:RSA )?PRIVATE KEY-----)([\s\S]*?)(-----END (?:RSA )?PRIVATE KEY-----)/;

function compactPem(_match: string, begin: string, body: string, end: string): string {
  return [begin, body.replace(/\s/g, ''), end].join('\n');
}

/** Macros sometimes carry a JSON-quoted PEM or a single-line copy of the key. */
function sign(algorithm: string, key: unknown, data: unknown): string {
  if (algorithm !== 'sha256') throw new Error('Expected sha256.');
  let pem = bytes(key).toString().trim();
  if (pem.startsWith('"')) pem = JSON.parse(pem) as string;
  pem = pem.replace(/\\n/g, '\n').replace(PEM_PATTERN, compactPem);
  const privateKey = crypto.createPrivateKey(pem);
  if (privateKey.asymmetricKeyType !== 'rsa') throw new Error('Expected an RSA private key.');
  return crypto.sign('sha256', bytes(data), privateKey).toString('hex');
}

interface EncodingApi {
  btoa(data: unknown): string;
  atob(data: unknown): string | Uint8Array;
  md5(data: unknown): string;
  sha256(data: unknown): string;
  hmac(algorithm: string, key: unknown, data: unknown): string;
  sign(algorithm: string, key: unknown, data: unknown): string;
}

export function encodingApi(legacy: boolean): EncodingApi {
  return {
    btoa: (data) => bytes(data).toString('base64'),
    atob: (data) => {
      const buffer = Buffer.from(data as string, 'base64');
      return legacy ? buffer.toString('utf8') : Uint8Array.from(buffer);
    },
    md5: (data) => digest('md5', data),
    sha256: (data) => digest('sha256', data),
    hmac,
    sign,
  };
}
