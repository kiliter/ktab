import React, { useEffect, useRef } from 'react';

interface Props {
  digits: string[];
  onChange: (next: string[]) => void;
  onComplete?: (fullCode: string) => void;
  autoFocusFirst?: boolean;
  spacing?: 'center' | 'between';
}

/**
 * Reusable 6-digit numeric TOTP input with paste auto-fill, backspace jump-back, and completion trigger.
 */
export const OtpCodeInput: React.FC<Props> = ({
  digits,
  onChange,
  onComplete,
  autoFocusFirst = false,
  spacing = 'center',
}) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!autoFocusFirst) return;
    const timer = window.setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [autoFocusFirst]);

  const handleChange = (idx: number, val: string) => {
    const cleaned = val.replace(/\D/g, '');
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < digits.length; i++) {
        next[i] = cleaned[i] || '';
      }
      onChange(next);
      inputRefs.current[Math.min(digits.length - 1, cleaned.length - 1)]?.focus();
      if (cleaned.length >= digits.length && onComplete) {
        onComplete(next.join(''));
      }
      return;
    }

    const next = [...digits];
    next[idx] = cleaned;
    onChange(next);
    if (cleaned && idx < digits.length - 1) {
      inputRefs.current[idx + 1]?.focus();
    }
    if (next.every((d) => d.length === 1) && onComplete) {
      onComplete(next.join(''));
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    }
  };

  return (
    <div
      className={`flex items-center gap-2 ${
        spacing === 'between' ? 'justify-between' : 'justify-center'
      }`}
    >
      {digits.map((d, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          value={d}
          inputMode="numeric"
          maxLength={6}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          className="w-11 h-12 rounded-xl bg-[#FFFDF9] border border-[#C89E42]/45 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/25 text-center font-mono-tech text-lg font-bold text-[#1C1917] outline-none shadow-2xs"
        />
      ))}
    </div>
  );
};
