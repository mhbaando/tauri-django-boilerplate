import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Inbox,
  Search,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import type { DataTableColumn, DataTableProps } from "./data-table-types";
import { cn } from "@/lib/utils";

export type {
  DataTableColumn,
  DataTablePagination,
  DataTableProps,
  DataTableSearchConfig,
} from "./data-table-types";

function searchTextForField<T>(
  row: T,
  field: string,
  columns: DataTableColumn<T>[],
): string {
  const column = columns.find((item) => item.id === field);
  if (column?.searchValue) return column.searchValue(row);

  if (row && typeof row === "object" && field in (row as Record<string, unknown>)) {
    const value = (row as Record<string, unknown>)[field];
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
  }
  return "";
}

/**
 * Shared shadcn table wrapper used by every list screen.
 *
 * Features:
 * - configurable search across column/row fields (local or controlled server-side)
 * - first checkbox selection column by default (`selectable={false}` to opt out)
 * - loading skeletons, empty state, optional toolbar/footer
 * - four-button pagination: First / Previous / Next / Last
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
  search,
  pagination,
  fixedLayout = false,
  selectable = true,
  selectedRowIds,
  onSelectionChange,
  rowClassName,
  onRowClick,
}: DataTableProps<T>) {
  const [internalSearch, setInternalSearch] = useState("");
  const [internalSelectedIds, setInternalSelectedIds] = useState<string[]>([]);

  const searchQuery = search?.value ?? internalSearch;
  const isServerSearch = Boolean(search?.onValueChange);
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const searchFields = search?.fields?.length
    ? search.fields
    : columns.map((column) => column.id);

  const displayRows =
    search && !isServerSearch && normalizedQuery
      ? rows.filter((row) =>
          searchFields.some((field) =>
            searchTextForField(row, field, columns).toLowerCase().includes(normalizedQuery),
          ),
        )
      : rows;

  const rowKey = (row: T, index: number) =>
    getRowId ? getRowId(row, index) : String(index);

  const selectedIds = selectedRowIds ?? internalSelectedIds;
  const updateSelection = (next: string[]) => {
    if (selectedRowIds === undefined) setInternalSelectedIds(next);
    onSelectionChange?.(next);
  };

  const pageRowIds = displayRows.map((row, index) => rowKey(row, index));
  const allPageSelected =
    pageRowIds.length > 0 && pageRowIds.every((id) => selectedIds.includes(id));
  const somePageSelected =
    !allPageSelected && pageRowIds.some((id) => selectedIds.includes(id));

  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = somePageSelected;
  }, [somePageSelected]);

  const toggleAll = () => {
    if (loading || pageRowIds.length === 0) return;
    const next = allPageSelected
      ? selectedIds.filter((id) => !pageRowIds.includes(id))
      : Array.from(new Set([...selectedIds, ...pageRowIds]));
    updateSelection(next);
  };

  const toggleRow = (id: string) => {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((selectedId) => selectedId !== id)
      : [...selectedIds, id];
    updateSelection(next);
  };

  const handleSearchChange = (next: string) => {
    if (search?.onValueChange) {
      search.onValueChange(next);
    } else if (!search?.value) {
      setInternalSearch(next);
    }
  };

  const clearSearch = () => {
    if (search?.onValueChange) {
      search.onValueChange("");
    } else {
      setInternalSearch("");
    }
  };

  const columnCount = Math.max(columns.length + (selectable ? 1 : 0), 1);
  const totalPages = pagination
    ? Math.max(1, Math.ceil(pagination.totalItems / Math.max(1, pagination.pageSize)))
    : 1;
  const currentPage = pagination ? pagination.page : 1;
  const hasQuery = normalizedQuery.length > 0;

  const handleRowKeyDown = (
    event: KeyboardEvent<HTMLTableRowElement>,
    row: T,
    index: number,
  ) => {
    if (!onRowClick) return;
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onRowClick(row, index);
    }
  };

  const searchInput = search ? (
    <div className="relative w-full sm:max-w-[260px]">
      <Search
        size={15}
        strokeWidth={1.75}
        className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        value={searchQuery}
        onChange={(event) => handleSearchChange(event.target.value)}
        placeholder={search.placeholder ?? "Search…"}
        aria-label={search.placeholder ?? "Search table"}
        className="h-9 rounded-[8px] bg-background pr-8 pl-8 text-sm"
      />
      {searchQuery && (
        <button
          type="button"
          onClick={clearSearch}
          aria-label="Clear search"
          className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <X size={13} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  ) : null;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-[12px] border border-border bg-card text-card-foreground",
        className,
      )}
    >
      {(search || toolbar) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {searchInput}
            {toolbar}
          </div>
        </div>
      )}

      <Table
        className={fixedLayout ? "table-fixed" : undefined}
        containerClassName={fixedLayout ? "overflow-x-hidden" : undefined}
      >
        {caption && <TableCaption className="sr-only">{caption}</TableCaption>}
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {selectable && (
              <TableHead className="w-10 px-3">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleAll}
                  disabled={loading || pageRowIds.length === 0}
                  aria-label="Select all rows"
                  className="size-4 cursor-pointer accent-primary align-middle disabled:cursor-not-allowed disabled:opacity-50"
                />
              </TableHead>
            )}
            {columns.map((column) => (
              <TableHead
                key={column.id}
                className={cn(column.headerClassName, fixedLayout && "overflow-hidden")}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>

        <TableBody>
          {loading ? (
            Array.from({ length: loadingRows }).map((_, rowIndex) => (
              <TableRow key={`skeleton-${rowIndex}`}>
                {selectable && (
                  <TableCell className="w-10 px-3">
                    <Skeleton className="size-4 rounded" />
                  </TableCell>
                )}
                {columns.map((column) => (
                  <TableCell key={column.id} className={column.className}>
                    <Skeleton className="h-4 w-full max-w-[180px]" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : displayRows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columnCount}
                className="h-44 px-4 py-10 text-center whitespace-normal"
              >
                <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
                  <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
                    {emptyIcon ?? <Inbox size={20} strokeWidth={1.75} aria-hidden="true" />}
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {hasQuery ? "No matching results" : emptyTitle}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {hasQuery
                      ? "Try a different search or clear the search field."
                      : emptyDescription}
                  </p>
                </div>
              </TableCell>
            </TableRow>
          ) : (
            displayRows.map((row, rowIndex) => {
              const key = rowKey(row, rowIndex);
              return (
                <TableRow
                  key={key}
                  data-state={selectedIds.includes(key) ? "selected" : undefined}
                  className={cn(
                    rowClassName?.(row, rowIndex),
                    onRowClick &&
                      "cursor-pointer focus-visible:bg-muted/50 focus-visible:outline-none",
                  )}
                  onClick={
                    onRowClick
                      ? (event) => {
                          const target = event.target as HTMLElement | null;
                          if (
                            target?.closest(
                              "button, a, input, select, textarea, [role='button'], [role='menuitem'], [role='menu'], [role='dialog'], [data-radix-popper-content-wrapper], [data-row-click-ignore]",
                            )
                          ) {
                            return;
                          }
                          onRowClick(row, rowIndex);
                        }
                      : undefined
                  }
                  onKeyDown={
                    onRowClick
                      ? (event) => handleRowKeyDown(event, row, rowIndex)
                      : undefined
                  }
                  tabIndex={onRowClick ? 0 : undefined}
                >
                  {selectable && (
                    <TableCell
                      className="w-10 px-3"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(key)}
                        onChange={() => toggleRow(key)}
                        onClick={(event) => event.stopPropagation()}
                        aria-label={`Select row ${rowIndex + 1}`}
                        className="size-4 cursor-pointer accent-primary align-middle"
                      />
                    </TableCell>
                  )}
                  {columns.map((column) => (
                    <TableCell
                      key={column.id}
                      className={cn(column.className, fixedLayout && "overflow-hidden")}
                    >
                      {column.truncate ? (
                        <div className="max-w-[220px] truncate">
                          {column.cell(row, rowIndex)}
                        </div>
                      ) : (
                        column.cell(row, rowIndex)
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>

      {(footer || pagination) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <div>
            {footer ??
              (pagination ? (
                <span>
                  {pagination.totalItems} item{pagination.totalItems === 1 ? "" : "s"} · Page{" "}
                  {currentPage} of {totalPages}
                </span>
              ) : null)}
          </div>
          {pagination && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={loading || currentPage <= 1}
                onClick={() => pagination.onPageChange(1)}
                aria-label="First page"
                title="First page"
                className="size-8 rounded-[8px]"
              >
                <ChevronsLeft size={14} strokeWidth={1.75} aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={loading || currentPage <= 1}
                onClick={() => pagination.onPageChange(Math.max(1, currentPage - 1))}
                aria-label="Previous page"
                title="Previous page"
                className="size-8 rounded-[8px]"
              >
                <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={loading || currentPage >= totalPages}
                onClick={() => pagination.onPageChange(Math.min(totalPages, currentPage + 1))}
                aria-label="Next page"
                title="Next page"
                className="size-8 rounded-[8px]"
              >
                <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={loading || currentPage >= totalPages}
                onClick={() => pagination.onPageChange(totalPages)}
                aria-label="Last page"
                title="Last page"
                className="size-8 rounded-[8px]"
              >
                <ChevronsRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
