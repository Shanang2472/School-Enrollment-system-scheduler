import React, { useState, useMemo, useRef, useEffect } from 'react';

export interface DataTableColumn<T> {
  id: string;
  header: string | React.ReactNode;
  sortValue?: (row: T) => string | number | null | undefined;
  csvValue?: (row: T) => string | number | null | undefined;
  cell: (row: T, rowIndex: number) => React.ReactNode;
  align?: 'left' | 'center' | 'right';
  sortable?: boolean;
  hideable?: boolean;
  defaultHidden?: boolean;
  width?: string;
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T) => string;

  // Search & Facets
  searchPlaceholder?: string;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchFilter?: (row: T, query: string) => boolean;
  toolbarLeft?: React.ReactNode;
  toolbarRight?: React.ReactNode;

  // Selection & Bulk Actions
  selectable?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (ids: string[]) => void;
  bulkActions?: (selectedRows: T[], clearSelection: () => void) => React.ReactNode;

  // Row Interactions
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  rowDragProps?: (row: T) => React.HTMLAttributes<HTMLTableRowElement>;
  renderExpandedRow?: (row: T) => React.ReactNode;
  isRowExpanded?: (row: T) => boolean;

  // Sorting, Pagination, Density, Export
  defaultSort?: { id: string; dir: 'asc' | 'desc' };
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  defaultDensity?: 'compact' | 'standard' | 'comfortable';
  enableColumnVisibility?: boolean;
  enableDensityToggle?: boolean;
  enableCsvExport?: boolean;
  csvFilename?: string;

  // Display
  title?: string;
  subtitle?: string;
  maxHeight?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  onResetFilters?: () => void;
  footerSummary?: React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  data,
  columns,
  getRowId,
  searchPlaceholder = 'Search records...',
  searchQuery: controlledSearch,
  onSearchChange,
  searchFilter,
  toolbarLeft,
  toolbarRight,
  selectable = false,
  selectedIds: controlledSelectedIds,
  onSelectionChange,
  bulkActions,
  onRowClick,
  rowClassName,
  rowDragProps,
  renderExpandedRow,
  isRowExpanded,
  defaultSort,
  defaultPageSize = 25,
  pageSizeOptions = [25, 50, 100, 250, -1],
  defaultDensity = 'compact',
  enableColumnVisibility = true,
  enableDensityToggle = true,
  enableCsvExport = true,
  csvFilename = 'export.csv',
  title,
  subtitle,
  maxHeight = 'min(66vh, 720px)',
  emptyTitle = 'No matching records',
  emptyDescription = 'Try adjusting your search query or clearing active filters.',
  onResetFilters,
  footerSummary,
  className = '',
}: DataTableProps<T>) {
  const [internalSearch, setInternalSearch] = useState('');
  const searchQuery = controlledSearch !== undefined ? controlledSearch : internalSearch;
  const setSearchQuery = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    else setInternalSearch(val);
    setPage(1);
  };

  const [sort, setSort] = useState<{ id: string; dir: 'asc' | 'desc' } | null>(defaultSort || null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);
  const [density, setDensity] = useState<'compact' | 'standard' | 'comfortable'>(defaultDensity);
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    columns.forEach(c => { if (c.defaultHidden) initial.add(c.id); });
    return initial;
  });
  const [showColMenu, setShowColMenu] = useState(false);
  const [internalSelected, setInternalSelected] = useState<string[]>([]);
  const colMenuRef = useRef<HTMLDivElement>(null);

  const selectedIds = controlledSelectedIds !== undefined ? controlledSelectedIds : internalSelected;
  const setSelectedIds = (next: string[]) => {
    if (onSelectionChange) onSelectionChange(next);
    else setInternalSelected(next);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) {
        setShowColMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter
  const filteredData = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !searchFilter) return data;
    return data.filter(row => searchFilter(row, q));
  }, [data, searchQuery, searchFilter]);

  // Sort
  const sortedData = useMemo(() => {
    if (!sort) return filteredData;
    const col = columns.find(c => c.id === sort.id);
    if (!col || !col.sortValue) return filteredData;
    const mult = sort.dir === 'asc' ? 1 : -1;
    return [...filteredData].sort((a, b) => {
      const va = col.sortValue!(a);
      const vb = col.sortValue!(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mult;
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * mult;
    });
  }, [filteredData, sort, columns]);

  // Pagination
  const totalRows = sortedData.length;
  const totalPages = pageSize === -1 ? 1 : Math.max(1, Math.ceil(totalRows / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedData = useMemo(() => {
    if (pageSize === -1) return sortedData;
    const start = (safePage - 1) * pageSize;
    return sortedData.slice(start, start + pageSize);
  }, [sortedData, safePage, pageSize]);

  const visibleColumns = useMemo(
    () => columns.filter(c => !hiddenCols.has(c.id)),
    [columns, hiddenCols]
  );

  const toggleSort = (col: DataTableColumn<T>) => {
    if (col.sortable === false || !col.sortValue) return;
    setSort(prev => {
      if (!prev || prev.id !== col.id) return { id: col.id, dir: 'asc' };
      if (prev.dir === 'asc') return { id: col.id, dir: 'desc' };
      return null;
    });
  };

  const toggleCol = (id: string) => {
    setHiddenCols(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const pageRowIds = useMemo(() => paginatedData.map(getRowId), [paginatedData, getRowId]);
  const allPageSelected = pageRowIds.length > 0 && pageRowIds.every(id => selectedIds.includes(id));
  const somePageSelected = pageRowIds.some(id => selectedIds.includes(id)) && !allPageSelected;

  const toggleSelectPage = () => {
    if (allPageSelected) {
      setSelectedIds(selectedIds.filter(id => !pageRowIds.includes(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...pageRowIds])));
    }
  };

  const toggleRowSelection = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter(x => x !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const selectedRows = useMemo(
    () => data.filter(row => selectedIds.includes(getRowId(row))),
    [data, selectedIds, getRowId]
  );

  const handleExportCsv = () => {
    const exportCols = visibleColumns.filter(c => c.csvValue || c.sortValue);
    if (exportCols.length === 0) return;

    const escapeCsv = (val: any) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };

    const headers = exportCols.map(c => escapeCsv(typeof c.header === 'string' ? c.header : c.id));
    const rows = sortedData.map(row =>
      exportCols.map(c => escapeCsv(c.csvValue ? c.csvValue(row) : c.sortValue?.(row) ?? '')).join(',')
    );

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = csvFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cellPad =
    density === 'compact' ? 'px-2.5 py-1.5 text-xs' :
    density === 'standard' ? 'px-3 py-2.5 text-xs' :
    'px-3.5 py-3 text-[13px]';

  const headPad =
    density === 'compact' ? 'px-2.5 py-2' :
    density === 'standard' ? 'px-3 py-2.5' :
    'px-3.5 py-3';

  const startItem = totalRows === 0 ? 0 : (safePage - 1) * (pageSize === -1 ? totalRows : pageSize) + 1;
  const endItem = pageSize === -1 ? totalRows : Math.min(safePage * pageSize, totalRows);

  return (
    <div className={`bg-white border border-slate-200 rounded-lg shadow-xs flex flex-col overflow-hidden ${className}`}>
      {/* Header / Title Bar (optional) */}
      {(title || toolbarRight) && (
        <div className="no-print px-3.5 py-2.5 border-b border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {title ? (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 truncate">{title}</h3>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 tabular-nums">
                  {totalRows}
                </span>
              </div>
              {subtitle && <p className="text-[11px] text-slate-500 truncate mt-0.5">{subtitle}</p>}
            </div>
          ) : <div />}
          {toolbarRight && <div className="flex flex-wrap items-center gap-1.5">{toolbarRight}</div>}
        </div>
      )}

      {/* Command & Filter Bar */}
      <div className="no-print px-3.5 py-2 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          {(searchFilter || onSearchChange) && (
            <div className="relative w-full sm:w-64">
              <svg className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full bg-white border border-slate-300 rounded-md pl-8 pr-7 py-1.5 text-xs font-medium text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title="Clear search"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              )}
            </div>
          )}
          {toolbarLeft}
        </div>

        {/* Table View Controls (Density, Columns, CSV) */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {enableDensityToggle && (
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5" title="Row density">
              {(['compact', 'standard', 'comfortable'] as const).map(d => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDensity(d)}
                  className={`px-2 py-1 text-[10px] font-semibold rounded transition-colors capitalize ${
                    density === d ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {d === 'compact' ? 'Compact' : d === 'standard' ? 'Normal' : 'Relaxed'}
                </button>
              ))}
            </div>
          )}

          {enableColumnVisibility && columns.some(c => c.hideable !== false) && (
            <div className="relative" ref={colMenuRef}>
              <button
                type="button"
                onClick={() => setShowColMenu(v => !v)}
                className="btn-ghost py-1.5 px-2.5 text-[11px]"
                title="Toggle columns"
              >
                <svg className="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7" />
                </svg>
                <span>Columns</span>
              </button>
              {showColMenu && (
                <div className="absolute right-0 mt-1 w-52 bg-white border border-slate-200 rounded-md shadow-lg z-30 py-1.5 animate-in fade-in">
                  <div className="px-3 py-1 border-b border-slate-100 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Visible Columns
                  </div>
                  <div className="max-h-60 overflow-y-auto py-1">
                    {columns.filter(c => c.hideable !== false).map(col => (
                      <label key={col.id} className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!hiddenCols.has(col.id)}
                          onChange={() => toggleCol(col.id)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="truncate">{typeof col.header === 'string' ? col.header : col.id}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {enableCsvExport && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn-ghost py-1.5 px-2.5 text-[11px]"
              title="Export current view to CSV"
            >
              <svg className="w-3.5 h-3.5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Contextual Bulk Actions Bar */}
      {selectable && selectedIds.length > 0 && (
        <div className="no-print px-3.5 py-2 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-semibold tabular-nums">
              {selectedIds.length} selected
            </span>
            {sortedData.length > paginatedData.length && selectedIds.length < sortedData.length && (
              <button
                type="button"
                onClick={() => setSelectedIds(sortedData.map(getRowId))}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Select all {sortedData.length} filtered
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Clear
            </button>
          </div>
          {bulkActions && (
            <div className="flex flex-wrap items-center gap-1.5">
              {bulkActions(selectedRows, () => setSelectedIds([]))}
            </div>
          )}
        </div>
      )}

      {/* Table Viewport */}
      <div className="overflow-auto print:overflow-visible print:max-h-none" style={{ maxHeight }}>
        <table className="w-full text-left border-separate border-spacing-0 min-w-[700px]">
          <thead className="sticky top-0 z-10 bg-slate-50">
            <tr>
              {selectable && (
                <th className={`${headPad} w-9 border-b border-slate-200 bg-slate-50 no-print`}>
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    ref={el => { if (el) el.indeterminate = somePageSelected; }}
                    onChange={toggleSelectPage}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    aria-label="Select all rows on page"
                  />
                </th>
              )}
              {visibleColumns.map(col => {
                const isSortable = col.sortable !== false && !!col.sortValue;
                const isSorted = sort?.id === col.id;
                return (
                  <th
                    key={col.id}
                    style={col.width ? { width: col.width } : undefined}
                    onClick={() => isSortable && toggleSort(col)}
                    className={`${headPad} border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap select-none ${
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                    } ${isSortable ? 'cursor-pointer hover:text-slate-800 hover:bg-slate-100/80 transition-colors' : ''} ${col.headerClassName || ''}`}
                  >
                    <span className={`inline-flex items-center gap-1 ${col.align === 'right' ? 'flex-row-reverse' : ''}`}>
                      <span>{col.header}</span>
                      {isSortable && (
                        <span className={`inline-flex flex-col text-[9px] leading-none ${isSorted ? 'text-blue-600' : 'text-slate-300'}`}>
                          <svg className="w-3 h-3" viewBox="0 0 16 16" fill="currentColor">
                            {isSorted && sort?.dir === 'asc' ? (
                              <path d="M8 4l4 5H4l4-5z" />
                            ) : isSorted && sort?.dir === 'desc' ? (
                              <path d="M8 12L4 7h8l-4 5z" />
                            ) : (
                              <path d="M8 3l3 4H5l3-4zm0 10L5 9h6l-3 4z" />
                            )}
                          </svg>
                        </span>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-slate-100">
            {paginatedData.map((row, idx) => {
              const id = getRowId(row);
              const isSelected = selectedIds.includes(id);
              const dragProps = rowDragProps ? rowDragProps(row) : {};
              const expanded = isRowExpanded ? isRowExpanded(row) : false;
              return (
                <React.Fragment key={id}>
                  <tr
                    {...dragProps}
                    onClick={() => onRowClick?.(row)}
                    className={`transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50/90'
                    } ${onRowClick ? 'cursor-pointer' : ''} ${rowClassName ? rowClassName(row) : ''} ${dragProps.className || ''}`}
                  >
                    {selectable && (
                      <td className={`${cellPad} border-b border-slate-100 no-print`} onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRowSelection(id)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          aria-label={`Select row ${id}`}
                        />
                      </td>
                    )}
                    {visibleColumns.map(col => (
                      <td
                        key={col.id}
                        className={`${cellPad} border-b border-slate-100 text-slate-700 ${
                          col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                        } ${col.cellClassName || ''}`}
                      >
                        {col.cell(row, (safePage - 1) * (pageSize === -1 ? 0 : pageSize) + idx)}
                      </td>
                    ))}
                  </tr>
                  {expanded && renderExpandedRow && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={visibleColumns.length + (selectable ? 1 : 0)} className="px-4 py-3 border-b border-slate-200">
                        {renderExpandedRow(row)}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}

            {paginatedData.length === 0 && (
              <tr>
                <td colSpan={visibleColumns.length + (selectable ? 1 : 0)} className="py-12 px-4 text-center">
                  <div className="max-w-sm mx-auto space-y-2">
                    <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                      </svg>
                    </div>
                    <p className="text-xs font-semibold text-slate-700">{emptyTitle}</p>
                    <p className="text-[11px] text-slate-500">{emptyDescription}</p>
                    {onResetFilters && (
                      <button type="button" onClick={onResetFilters} className="btn-ghost mt-2 text-[11px]">
                        Reset Filters
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination & Summary Footer */}
      <div className="no-print px-3.5 py-2 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="tabular-nums text-[11px]">
            Showing <span className="font-semibold text-slate-900">{startItem}</span>–<span className="font-semibold text-slate-900">{endItem}</span> of{' '}
            <span className="font-semibold text-slate-900">{totalRows}</span>
            {totalRows !== data.length && <span className="text-slate-400"> (filtered from {data.length})</span>}
          </span>
          {footerSummary}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500">Rows:</span>
            <select
              value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
              className="bg-white border border-slate-300 rounded px-1.5 py-1 text-[11px] font-semibold text-slate-700 outline-none focus:border-blue-600"
            >
              {pageSizeOptions.map(opt => (
                <option key={opt} value={opt}>{opt === -1 ? 'All' : opt}</option>
              ))}
            </select>
          </div>

          {pageSize !== -1 && totalPages > 1 && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage(1)}
                disabled={safePage <= 1}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                «
              </button>
              <button
                type="button"
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Prev
              </button>
              <span className="px-2 text-[11px] font-medium tabular-nums text-slate-700">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next
              </button>
              <button
                type="button"
                onClick={() => setPage(totalPages)}
                disabled={safePage >= totalPages}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                »
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default DataTable;
