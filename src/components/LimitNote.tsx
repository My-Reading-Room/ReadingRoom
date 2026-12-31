import { Icon } from "@/components/Icon";

/** An info note that says a limit was reached and why it exists (friends, group size, feed length). */
export function LimitNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="limit-note" role="note">
      <Icon name="info" />
      <span>{children}</span>
    </p>
  );
}
