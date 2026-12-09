import { Link } from "react-router-dom";
import { EmptyState } from "../components/ui";

export function NotFound() {
  return (
    <EmptyState title="Page not found">
      <span>
        We could not find that page. <Link className="font-semibold text-teal-800 underline" to="/">Return to MediSlot</Link>
      </span>
    </EmptyState>
  );
}
