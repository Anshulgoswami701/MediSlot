import { Button } from "./ui";

export function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  label = "Pagination",
  disabled = false,
}) {
  if (totalPages <= 1) {
    return null;
  }

  const page = Math.min(Math.max(1, currentPage), totalPages);

  return (
    <nav className="flex flex-wrap items-center justify-center gap-4" aria-label={label}>
      <Button
        variant="secondary"
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </Button>
      <span className="text-sm font-medium text-slate-700" aria-live="polite">
        Page {page} of {totalPages}
      </span>
      <Button
        variant="secondary"
        disabled={disabled || page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
