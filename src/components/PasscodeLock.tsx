import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, KeyRound, ScanFace } from 'lucide-react';
import appIcon from '../assets/app-icon.png';
import {
  hasRegisteredBiometric,
  isBiometricSupported,
  verifyBiometricUnlock,
} from '../utils/biometrics';

interface PasscodeLockProps {
  expectedPin: string;
  organizerName: string;
  biometricEnabled?: boolean;
  onUnlock: () => void;
}

const MAX_FACE_ID_ATTEMPTS = 2;

export const PasscodeLock: React.FC<PasscodeLockProps> = ({
  expectedPin,
  organizerName,
  biometricEnabled,
  onUnlock,
}) => {
  const [entered, setEntered] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [canUseFaceId, setCanUseFaceId] = useState(false);
  const [biometricChecked, setBiometricChecked] = useState(false);
  const [checkingFaceId, setCheckingFaceId] = useState(false);
  const [faceIdFails, setFaceIdFails] = useState(0);
  const [forcePinMode, setForcePinMode] = useState(false);

  const checkingRef = useRef(false);
  const didAutoPromptRef = useRef(false);

  const runFaceId = useCallback(
    async (isAuto: boolean) => {
      if (checkingRef.current) return;
      checkingRef.current = true;
      setCheckingFaceId(true);
      setError(null);
      const startedAt = Date.now();
      try {
        const ok = await verifyBiometricUnlock();
        if (ok) {
          onUnlock();
          return;
        }
        setFaceIdFails((prev) => {
          const next = prev + 1;
          if (next >= MAX_FACE_ID_ATTEMPTS) {
            setForcePinMode(true);
            setError('Face ID failed twice — enter 4-digit PIN');
          } else {
            setError(`Face ID didn't match (${next}/${MAX_FACE_ID_ATTEMPTS}) — tap to try again`);
          }
          return next;
        });
      } catch {
        const elapsedMs = Date.now() - startedAt;
        // If iOS silently rejected auto-prompt without showing Face ID (<250ms), wait for user tap without counting a fail
        if (isAuto && elapsedMs < 250) {
          setError(null);
        } else {
          setFaceIdFails((prev) => {
            const next = prev + 1;
            if (next >= MAX_FACE_ID_ATTEMPTS) {
              setForcePinMode(true);
              setError('Face ID failed twice — enter 4-digit PIN');
            } else {
              setError(`Face ID failed (${next}/${MAX_FACE_ID_ATTEMPTS}) — tap to try again`);
            }
            return next;
          });
        }
      } finally {
        checkingRef.current = false;
        setCheckingFaceId(false);
      }
    },
    [onUnlock]
  );

  useEffect(() => {
    let active = true;
    if (!biometricEnabled || !hasRegisteredBiometric()) {
      setCanUseFaceId(false);
      setBiometricChecked(true);
      return;
    }
    void isBiometricSupported().then((supported) => {
      if (!active) return;
      setCanUseFaceId(supported);
      setBiometricChecked(true);
      if (supported && !didAutoPromptRef.current) {
        didAutoPromptRef.current = true;
        void runFaceId(true);
      }
    });
    return () => {
      active = false;
    };
  }, [biometricEnabled, runFaceId]);

  const showPinPad = !canUseFaceId || forcePinMode || faceIdFails >= MAX_FACE_ID_ATTEMPTS;

  const pressDigit = (d: string) => {
    if (entered.length >= 4) return;
    const next = entered + d;
    setEntered(next);
    setError(null);

    if (next.length === 4) {
      if (next === expectedPin) {
        onUnlock();
      } else {
        setError('Incorrect Passcode — Try Again');
        setTimeout(() => {
          setEntered('');
        }, 420);
      }
    }
  };

  const backspace = () => {
    setEntered((prev) => prev.slice(0, -1));
    setError(null);
  };

  return (
    <div className="pin-screen">
      <img
        src={appIcon}
        alt="Jade"
        style={{ width: 68, height: 68, borderRadius: 18, boxShadow: '0 8px 24px rgba(0,0,0,0.35)' }}
      />
      <div style={{ textAlign: 'center', maxWidth: 280 }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: '0 0 6px' }}>
          {organizerName}
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: error ? '#fca5a5' : 'rgba(255,255,255,0.78)' }}>
          {error
            ? error
            : !showPinPad
            ? checkingFaceId
              ? 'Scanning Face ID...'
              : 'Tap Face ID to unlock'
            : 'Enter 4-digit passcode'}
        </p>
      </div>

      {/* Face ID First View (until 2 failed attempts or user chooses PIN) */}
      {biometricChecked && !showPinPad ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 20,
            marginTop: 12,
          }}
        >
          <button
            type="button"
            disabled={checkingFaceId}
            aria-label="Unlock with Face ID"
            onClick={() => {
              void runFaceId(false);
            }}
            style={{
              width: 96,
              height: 96,
              borderRadius: 28,
              background: 'rgba(255, 255, 255, 0.14)',
              border: '1.5px solid rgba(245, 223, 162, 0.45)',
              color: '#f5dfa2',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              boxShadow: '0 10px 28px rgba(0,0,0,0.28)',
              cursor: 'pointer',
            }}
          >
            <ScanFace size={40} />
            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.02em' }}>
              {checkingFaceId ? 'Scanning...' : faceIdFails > 0 ? 'Try Again' : 'Face ID'}
            </span>
          </button>

          <button
            type="button"
            style={{
              color: 'rgba(255, 255, 255, 0.72)',
              fontSize: 13,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
            }}
            onClick={() => {
              setForcePinMode(true);
              setError(null);
            }}
          >
            <KeyRound size={14} />
            Use 4-Digit PIN
          </button>
        </div>
      ) : biometricChecked ? (
        <>
          <div className="pin-dots" aria-label="Passcode digits">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`pin-dot ${i < entered.length ? 'filled' : ''}`} />
            ))}
          </div>

          <div className="pin-pad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button key={d} type="button" className="pin-key" onClick={() => pressDigit(d)}>
                {d}
              </button>
            ))}
            {canUseFaceId ? (
              <button
                type="button"
                className="pin-key"
                aria-label="Try Face ID"
                disabled={checkingFaceId}
                onClick={() => {
                  void runFaceId(false);
                }}
              >
                <ScanFace size={26} color="#f5dfa2" />
              </button>
            ) : (
              <div />
            )}
            <button type="button" className="pin-key" onClick={() => pressDigit('0')}>
              0
            </button>
            <button type="button" className="pin-key" aria-label="Backspace" onClick={backspace}>
              <Delete size={24} />
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
};
