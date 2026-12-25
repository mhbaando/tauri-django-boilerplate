import type { ReactNode } from "react";

export type DataTableColumn<T> = {
  id: string;
  header: ReactNode;
  cell: (row: T, index: number) => ReactNode;
  className?: string;
  headerClassName?: string;
  /** Truncate long cell values with ellipsis (max-width 220px). */
  truncate?: boolean;
  /** Optional extractor used by table search. */
  searchValue?: (row: T) => string;
};

export type DataTableSearchConfig = {
  /**
   * Row/column field keys to search. For custom cells pass `searchValue` on the
   * column and reference its `id` here.
   */
  fields?: string[];
  placeholder?: string;
  /** Controlled query value (optional). */
  value?: string;
  /**
   * Provide for server-side search: the parent receives the query and reloads
   * rows. Without this callback the table filters loaded rows locally.
   */
  onValueChange?: (value: string) => void;
};

export type DataTablePagination = {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
};

export type DataTableProps<T> = {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowId?: (row: T, index: number) => string;
  loading?: boolean;
  loadingRows?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: ReactNode;
  caption?: string;
  className?: string;
  toolbar?: ReactNode;
  footer?: ReactNode;
  search?: DataTableSearchConfig;
  pagination?: DataTablePagination;
  /** Use fixed table layout so columns fit and truncate instead of overflowing. */
  fixedLayout?: boolean;
  /** Adds a checkbox selection column as the first column (default: true). */
  selectable?: boolean;
  selectedRowIds?: string[];
  onSelectionChange?: (selectedIds: string[]) => void;
  rowClassName?: (row: T, index: number) => string | undefined;
  onRowClick?: (row: T, index: number) => void;
};
