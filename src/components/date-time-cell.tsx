import { formatDateTimeParts } from "@/lib/date";

type DateTimeCellProps = {
  value: string | null | undefined;
  placeholder?: string;
};

/** Stacked date/time cell used in every list table to keep date columns narrow. */
export function DateTimeCell({ value, placeholder = "—" }: DateTimeCellProps) {
  const parts = formatDateTimeParts(value);
  if (!parts) {
    return <span className="text-xs text-muted-foreground">{placeholder}</span>;
  }
  return (
    <div className="flex min-w-0 flex-col whitespace-normal leading-tight">
      <span className="truncate text-xs text-foreground">{parts.date}</span>
      {parts.time && (
        <span className="truncate font-mono text-[10px] text-muted-foreground">
          {parts.time}
        </span>
      )}
    </div>
  );
}
