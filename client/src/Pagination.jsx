import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useState, useEffect } from 'react';

export function usePage(rows, search, filters, size = 25) {
  const [selected, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [search, filters]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(pages, selected);
  const offset = (current - 1) * size;
  const visible = rows.slice(offset, offset + size);
  return {
    visible,
    pager: { pages, current, setPage, first: offset + 1, last: offset + visible.length, total: rows.length },
  };
}

export function Pagination({ pages, current, setPage, first, last, total }) {
  if (pages < 2) return null;
  const move = (event, value) => {
    const panel = event.currentTarget.closest('.table-panel');
    setPage(value);
    panel?.scrollIntoView({ block: 'start' });
    panel?.querySelector('.result-count')?.focus({ preventScroll: true });
  };
  return (
    <div className="table-bottom flex-wrap gap-2">
      <span aria-live="polite">
        {first}–{last} of {total}
      </span>
      <div role="group" aria-label="Record pages">
        <button
          type="button"
          aria-label="Previous page"
          className="pager-button min-h-10 min-w-10 enabled:hover:bg-teal-50 disabled:opacity-40"
          disabled={current <= 1}
          onClick={(e) => move(e, current - 1)}
        >
          <ArrowLeft size={16} />
        </button>
        <span className="px-1 font-semibold text-teal-800">
          {current} / {pages}
        </span>
        <button
          type="button"
          aria-label="Next page"
          className="pager-button min-h-10 min-w-10 enabled:hover:bg-teal-50 disabled:opacity-40"
          disabled={current >= pages}
          onClick={(e) => move(e, current + 1)}
        >
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
