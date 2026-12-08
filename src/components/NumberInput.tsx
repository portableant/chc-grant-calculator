import { useEffect, useState } from 'react';

interface NumberInputProps {
  id: string;
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  step?: number;
  className?: string;
}

/**
 * Controlled numeric input that allows clearing the field cleanly while editing
 * (instead of snapping back to 0 on backspace) and strips leading zeros on typing.
 */
export function NumberInput({
  id,
  value,
  onValueChange,
  min = 0,
  step = 1,
  className,
}: NumberInputProps) {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  // Sync external value changes (e.g., preset change, ONS household fill, Reset Example)
  useEffect(() => {
    if (!focused) {
      setText(String(value));
    } else if (text !== '' && Number(text) !== value) {
      setText(String(value));
    }
  }, [value, focused]);

  const handleChange = (raw: string) => {
    // Allow clearing the input completely while editing
    if (raw === '') {
      setText('');
      onValueChange(min);
      return;
    }

    // Strip redundant leading zeros (e.g. "05" -> "5", keeping "0" or "0.5")
    const normalized = raw.replace(/^0+(?=\d)/, '');
    setText(normalized);

    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) {
      onValueChange(Math.max(min, parsed));
    }
  };

  const handleBlur = () => {
    setFocused(false);
    if (text.trim() === '' || !Number.isFinite(Number(text))) {
      setText(String(min));
      onValueChange(min);
    } else {
      const clamped = Math.max(min, Number(text));
      setText(String(clamped));
      onValueChange(clamped);
    }
  };

  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      step={step}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      className={className}
    />
  );
}
