export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomTokenHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateProjectApiKey(): { rawKey: string; prefix: string } {
  const secret = randomTokenHex(24);
  const rawKey = `za_live_${secret}`;
  const prefix = rawKey.slice(0, 16);
  return { rawKey, prefix };
}

export function generateDeployToken(): { rawToken: string; prefix: string } {
  const secret = randomTokenHex(24);
  const rawToken = `za_deploy_${secret}`;
  const prefix = rawToken.slice(0, 18);
  return { rawToken, prefix };
}

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateLicenseKeyCode(prefix = 'ZA'): string {
  const cleanPrefix = prefix
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || 'ZA';

  const segment = (len: number) => {
    const bytes = new Uint8Array(len);
    crypto.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
    }
    return out;
  };

  return `${cleanPrefix}-${segment(4)}-${segment(4)}-${segment(4)}-${segment(4)}`;
}

export function slugifyProjectName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base.length >= 2 ? base : `project-${randomTokenHex(3)}`;
}

export function generateDocId(prefix: string): string {
  return `${prefix}_${randomTokenHex(10)}`;
}

export function maskKeyCode(keyCode: string): string {
  if (keyCode.length <= 10) return `${keyCode.slice(0, 4)}***`;
  return `${keyCode.slice(0, 7)}...${keyCode.slice(-4)}`;
}
