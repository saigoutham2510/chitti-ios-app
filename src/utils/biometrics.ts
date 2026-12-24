/**
 * Local-only Face ID / Touch ID unlock helper using WebAuthn Platform Authenticator.
 * Works on HTTPS origins (e.g., GitHub Pages) in iPhone Safari & installed Home Screen PWAs.
 * Always pairs with the 4-digit PIN as a guaranteed fallback.
 */

const BIOMETRIC_CRED_KEY = 'jade_biometric_cred_id_v1';

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const arr = new Uint8Array(buffer);
  crypto.getRandomValues(arr);
  return arr;
}

export async function isBiometricSupported(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    !window.PublicKeyCredential ||
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
  ) {
    return false;
  }
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function getSavedBiometricCredentialId(): string | null {
  try {
    return localStorage.getItem(BIOMETRIC_CRED_KEY);
  } catch {
    return null;
  }
}

export function hasRegisteredBiometric(): boolean {
  return Boolean(getSavedBiometricCredentialId());
}

export function clearBiometricCredential(): void {
  try {
    localStorage.removeItem(BIOMETRIC_CRED_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Registers a device-local Face ID / Touch ID credential on this iPhone / browser.
 */
export async function registerBiometricUnlock(appLabel = 'Jade'): Promise<boolean> {
  const supported = await isBiometricSupported();
  if (!supported) {
    throw new Error('Face ID / Touch ID is not supported in this browser.');
  }

  const rpId = window.location.hostname;
  const userId = randomBytes(16);
  const challenge = randomBytes(32);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: appLabel || 'Jade',
        id: rpId,
      },
      user: {
        id: userId,
        name: 'owner@jade.local',
        displayName: `${appLabel || 'Jade'} Owner`,
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' }, // ES256 (iOS Secure Enclave)
        { alg: -257, type: 'public-key' }, // RS256 fallback
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential || !credential.rawId) {
    return false;
  }

  const credId = bufferToBase64Url(credential.rawId);
  localStorage.setItem(BIOMETRIC_CRED_KEY, credId);
  return true;
}

/**
 * Prompts Face ID / Touch ID to unlock Jade on this device.
 */
export async function verifyBiometricUnlock(): Promise<boolean> {
  const credId = getSavedBiometricCredentialId();
  if (!credId) return false;
  const supported = await isBiometricSupported();
  if (!supported) return false;

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      rpId: window.location.hostname,
      allowCredentials: [
        {
          id: base64UrlToUint8Array(credId),
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  });

  return Boolean(assertion);
}
