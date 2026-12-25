type BrandMarkProps = {
  className?: string;
  title?: string;
};

export function BrandMark({ className = "size-9", title = "Boilerplate" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label={title}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <polygon
        points="12,4 52,4 60,12 60,52 52,60 12,60 4,52 4,12"
        fill="#17212B"
        stroke="#526170"
        strokeOpacity="0.35"
        strokeWidth="1"
      />
      <circle cx="14" cy="14" r="2.2" fill="#5A6876" />
      <circle cx="50" cy="14" r="2.2" fill="#5A6876" />
      <circle cx="14" cy="50" r="2.2" fill="#5A6876" />
      <circle cx="50" cy="50" r="2.2" fill="#5A6876" />
      <rect x="18" y="18" width="17" height="7" rx="0.5" fill="#F2B632" />
      <rect x="22" y="25" width="17" height="7" rx="0.5" fill="#E0672F" />
      <rect x="26" y="32" width="17" height="7" rx="0.5" fill="#3FAE82" />
    </svg>
  );
}

export function BrandLockup({
  compact = false,
  inverted = false,
  className = "",
}: {
  compact?: boolean;
  inverted?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <BrandMark className={compact ? "size-8" : "size-9"} />
      <div className="min-w-0 leading-none">
        <div
          className={`font-heading text-[17px] font-bold tracking-[-0.01em] ${
            inverted ? "text-[#EEF1F3]" : "text-foreground"
          }`}
        >
          Boilerplate
        </div>
        {!compact && (
          <div
            className={`mt-1 font-mono text-[10px] tracking-[0.06em] ${
              inverted ? "text-[#A7B4C0]" : "text-muted-foreground"
            }`}
          >
            django + rust + tauri
          </div>
        )}
      </div>
    </div>
  );
}
