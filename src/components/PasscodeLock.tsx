import React, { useState } from 'react';
import { Delete } from 'lucide-react';
import appIcon from '../assets/app-icon.png';

interface PasscodeLockProps {
  expectedPin: string;
  organizerName: string;
  onUnlock: () => void;
}

export const PasscodeLock: React.FC<PasscodeLockProps> = ({
  expectedPin,
  organizerName,
  onUnlock,
}) => {
  const [entered, setEntered] = useState('');
  const [error, setError] = useState(false);

  const pressDigit = (d: string) => {
    if (entered.length >= 4) return;
    const next = entered + d;
    setEntered(next);
    setError(false);

    if (next.length === 4) {
      if (next === expectedPin) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => {
          setEntered('');
          setError(false);
        }, 420);
      }
    }
  };

  const backspace = () => {
    setEntered((prev) => prev.slice(0, -1));
    setError(false);
  };

  return (
    <div className="pin-screen">
      <img
        src={appIcon}
        alt="Chitti"
        style={{ width: 64, height: 64, borderRadius: 16, boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}
      />
      <div style={{ textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: '0 0 4px' }}>
          {organizerName}
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: error ? '#fca5a5' : 'rgba(255,255,255,0.75)' }}>
          {error ? 'Incorrect Passcode — Try Again' : 'Enter 4-digit passcode'}
        </p>
      </div>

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
        <div />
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
