import React, { useEffect, useState } from 'react';
import { Delete, ScanFace } from 'lucide-react';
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

export const PasscodeLock: React.FC<PasscodeLockProps> = ({
  expectedPin,
  organizerName,
  biometricEnabled,
  onUnlock,
}) => {
  const [entered, setEntered] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [canUseFaceId, setCanUseFaceId] = useState(false);
  const [checkingFaceId, setCheckingFaceId] = useState(false);

  useEffect(() => {
    let active = true;
    if (!biometricEnabled || !hasRegisteredBiometric()) {
      setCanUseFaceId(false);
      return;
    }
    void isBiometricSupported().then((supported) => {
      if (active) setCanUseFaceId(supported);
    });
    return () => {
      active = false;
    };
  }, [biometricEnabled]);

  const handleFaceIdUnlock = async () => {
    if (checkingFaceId) return;
    setCheckingFaceId(true);
    setError(null);
    try {
      const ok = await verifyBiometricUnlock();
      if (ok) {
        onUnlock();
        return;
      }
      setError('Face ID not recognized — use PIN or try again');
    } catch {
      setError('Face ID cancelled — enter 4-digit PIN');
    } finally {
      setCheckingFaceId(false);
    }
  };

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
        style={{ width: 64, height: 64, borderRadius: 16, boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}
      />
      <div style={{ textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: '0 0 4px' }}>
          {organizerName}
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: error ? '#fca5a5' : 'rgba(255,255,255,0.75)' }}>
          {error
            ? error
            : canUseFaceId
            ? 'Unlock with Face ID or 4-digit PIN'
            : 'Enter 4-digit passcode'}
        </p>
      </div>

      {canUseFaceId && (
        <button
          type="button"
          className="btn btn-sm"
          disabled={checkingFaceId}
          style={{
            background: 'rgba(255, 255, 255, 0.16)',
            color: '#f5dfa2',
            border: '1px solid rgba(245, 223, 162, 0.35)',
            padding: '0 16px',
            minHeight: 38,
            borderRadius: 999,
            fontSize: 13.5,
          }}
          onClick={() => {
            void handleFaceIdUnlock();
          }}
        >
          <ScanFace size={17} />
          {checkingFaceId ? 'Checking Face ID...' : 'Unlock with Face ID'}
        </button>
      )}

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
            aria-label="Unlock with Face ID"
            disabled={checkingFaceId}
            onClick={() => {
              void handleFaceIdUnlock();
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
    </div>
  );
};
