import { useRef, useState } from "react";

const OTP_LENGTH = 6;

type OtpInputProps = {
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
};

export function OtpInput({
  onChange,
  disabled = false,
  invalid = false,
  autoFocus = true,
}: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const [digits, setDigits] = useState<string[]>(() => Array(OTP_LENGTH).fill(""));

  const commit = (next: string[]) => {
    setDigits(next);
    onChange(next.join(""));
  };

  const focusIndex = (index: number) => {
    const target = inputsRef.current[Math.max(0, Math.min(index, OTP_LENGTH - 1))];
    target?.focus();
    target?.select();
  };

  const setValueAt = (index: number, digit: string) => {
    const next = [...digits];
    next[index] = digit;
    commit(next);
  };

  const handleChange = (index: number, rawValue: string) => {
    const numeric = rawValue.replace(/\D/g, "");

    if (!numeric) {
      setValueAt(index, "");
      return;
    }

    if (numeric.length > 1) {
      const next = [...digits];
      for (let offset = 0; offset < numeric.length && index + offset < OTP_LENGTH; offset++) {
        next[index + offset] = numeric[offset];
      }
      commit(next);
      focusIndex(Math.min(index + numeric.length, OTP_LENGTH - 1));
      return;
    }

    setValueAt(index, numeric);
    if (index < OTP_LENGTH - 1) focusIndex(index + 1);
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      event.preventDefault();
      setValueAt(index - 1, "");
      focusIndex(index - 1);
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusIndex(index - 1);
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusIndex(index + 1);
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;

    const next = Array(OTP_LENGTH).fill("");
    for (let index = 0; index < pasted.length; index++) {
      next[index] = pasted[index];
    }
    commit(next);
    focusIndex(Math.min(pasted.length, OTP_LENGTH) - 1);
  };

  return (
    <div
      role="group"
      aria-label="6-digit verification code"
      className="flex items-center justify-between gap-2 sm:gap-2.5"
    >
      {Array.from({ length: OTP_LENGTH }).map((_, index) => (
        <input
          key={index}
          ref={(node) => {
            inputsRef.current[index] = node;
          }}
          value={digits[index] ?? ""}
          onChange={(event) => handleChange(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          onFocus={(event) => event.target.select()}
          autoFocus={autoFocus && index === 0}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          pattern="[0-9]*"
          maxLength={1}
          aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
          aria-invalid={invalid || undefined}
          className="h-12 w-full min-w-0 rounded-[8px] border border-input bg-background text-center font-mono text-xl font-medium text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 sm:h-13"
        />
      ))}
    </div>
  );
}
