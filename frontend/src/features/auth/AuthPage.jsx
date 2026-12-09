import { Card, PageHeader } from "../../components/ui";

export function AuthPage({ eyebrow, title, description, children }) {
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <Card>{children}</Card>
    </div>
  );
}
