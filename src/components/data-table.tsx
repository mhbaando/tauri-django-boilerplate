import { Inbox } from "lucide-react";
import type { KeyboardEvent } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { DataTableProps } from "./data-table-types";
import { cn } from "@/lib/utils";

export type { DataTableColumn, DataTableProps } from "./data-table-types";

/**
 * Shared shadcn table wrapper used by every list screen.
 *
 * Usage:
 *   const columns: DataTableColumn<User>[] = [
 *     { id: "email", header: "Email", cell: (user) => user.email },
 *   ];
 *   <DataTable columns={columns} rows={users} getRowId={(user) => user.id} />
 */
export function DataTable<T>({
  columns,
  rows,
  getRowId,
  loading = false,
  loadingRows = 5,
  emptyTitle = "No results yet",
  emptyDescription,
  emptyIcon,
  caption,
  className,
  toolbar,
  footer,
  rowClassName,
  onRowClick,
}: DataTableProps<T>) {
  const columnCount = Math.max(columns.length, 1);

  const handleRowKeyDown = (
    event: KeyboardEvent<HTMLTableRowElement>,
    row: T,
    index: number,
  ) => {
    if (!onRowClick) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onRowClick(row, index);
    }
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-[12px] border border-border bg-card text-card-foreground",
        className,
      )}
    >
      {toolbar && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          {toolbar}
        </div>
      )}

      <Table>
        {caption && <TableCaption className="sr-only">{caption}</TableCaption>}
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {columns.map((column) => (
              <TableHead key={column.id} className={column.headerClassName}>
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>

        <TableBody>
          {loading ? (
            Array.from({ length: loadingRows }).map((_, rowIndex) => (
              <TableRow key={`skeleton-${rowIndex}`}>
                {columns.map((column) => (
                  <TableCell key={column.id} className={column.className}>
                    <Skeleton className="h-4 w-full max-w-[180px]" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columnCount}
                className="h-44 px-4 py-10 text-center whitespace-normal"
              >
                <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
                  <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
                    {emptyIcon ?? (
                      <Inbox size={20} strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-sm font-medium text-foreground">{emptyTitle}</p>
                  {emptyDescription && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {emptyDescription}
                    </p>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row, rowIndex) => {
              const key = getRowId ? getRowId(row, rowIndex) : rowIndex;
              return (
                <TableRow
                  key={key}
                  className={cn(
                    rowClassName?.(row, rowIndex),
                    onRowClick && "cursor-pointer focus-visible:bg-muted/50 focus-visible:outline-none",
                  )}
                  onClick={onRowClick ? () => onRowClick(row, rowIndex) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (event) => handleRowKeyDown(event, row, rowIndex)
                      : undefined
                  }
                  tabIndex={onRowClick ? 0 : undefined}
                >
                  {columns.map((column) => (
                    <TableCell key={column.id} className={column.className}>
                      {column.cell(row, rowIndex)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>

      {footer && (
        <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
          {footer}
        </div>
      )}
    </div>
  );
}
