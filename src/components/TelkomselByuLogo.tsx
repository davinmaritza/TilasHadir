interface TelkomselByuLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function TelkomselByuLogo({
  compact = false,
  size,
}: TelkomselByuLogoProps) {
  const resolvedSize: 'sm' | 'md' | 'lg' = size ?? (compact ? 'sm' : 'md');

  const telkomselIconSize =
    resolvedSize === 'lg' ? 32 : resolvedSize === 'md' ? 26 : 22;
  const telkomselTextClass =
    resolvedSize === 'lg'
      ? 'text-base'
      : resolvedSize === 'md'
        ? 'text-sm'
        : 'text-xs';
  const dividerClass =
    resolvedSize === 'lg'
      ? 'h-8 w-px bg-slate-200 shrink-0'
      : resolvedSize === 'md'
        ? 'h-6 w-px bg-slate-200 shrink-0'
        : 'h-4 w-px bg-slate-200 shrink-0';
  const byuWidth =
    resolvedSize === 'lg' ? 104 : resolvedSize === 'md' ? 76 : 42;
  const byuHeight =
    resolvedSize === 'lg' ? 44 : resolvedSize === 'md' ? 32 : 20;

  return (
    <div
      className={`inline-flex items-center shrink-0 select-none ${
        resolvedSize === 'lg' ? 'gap-3.5' : 'gap-2.5'
      }`}
      aria-label="Logo Telkomsel by.U"
    >
      {/* Telkomsel Mark + Wordmark */}
      <div
        className={`inline-flex items-center ${
          resolvedSize === 'lg' ? 'gap-2' : 'gap-1.5'
        }`}
      >
        <svg
          width={telkomselIconSize}
          height={telkomselIconSize}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M16 2L28.124 9V23L16 30L3.876 23V9L16 2Z"
            fill="#E11D2E"
          />
          <path
            d="M16 7.5C11.858 7.5 8.5 10.858 8.5 15C8.5 17.52 9.744 19.75 11.65 21.11L13.75 17.85C12.79 17.16 12.16 16.04 12.16 14.78C12.16 12.71 13.84 11.03 15.91 11.03C17.98 11.03 19.66 12.71 19.66 14.78C19.66 16.04 19.03 17.16 18.07 17.85L20.17 21.11C22.076 19.75 23.32 17.52 23.32 15C23.32 10.858 19.962 7.5 16 7.5Z"
            fill="#FFFFFF"
          />
          <circle cx="16" cy="15.2" r="2.1" fill="#FFFFFF" />
        </svg>
        <span
          className={`font-bold tracking-tight text-slate-900 whitespace-nowrap ${telkomselTextClass}`}
        >
          Telkomsel
        </span>
      </div>

      <span className={dividerClass} aria-hidden="true" />

      {/* by.U Mark + Wordmark */}
      <div className="inline-flex items-center">
        <svg
          width={byuWidth}
          height={byuHeight}
          viewBox="0 0 64 28"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="by.U"
        >
          <rect width="64" height="28" rx="7" fill="#00A8E8" />
          <text
            x="32"
            y="19.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="Plus Jakarta Sans, DM Sans, system-ui, sans-serif"
            fontWeight="800"
            fontSize="15"
            letterSpacing="-0.4"
          >
            by.U
          </text>
          <circle cx="30.6" cy="18.2" r="1.9" fill="#FF8A00" />
        </svg>
      </div>
    </div>
  );
}
