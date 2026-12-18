"use client";

import { useNotifications } from "@/hooks/useNotifications";
import { cn } from "@/lib/cn";

export function NotificationCount({ className }: { className?: string }) {
  const { unreadCount } = useNotifications();
  if (unreadCount === 0) return null;
  return (
    <span
      className={cn(
        "bg-accent-soft text-accent rounded-full px-1.5 text-xs font-semibold",
        className,
      )}
    >
      <span className="sr-only">{unreadCount} ungelesene Benachrichtigungen</span>
      <span aria-hidden>{unreadCount > 99 ? "99+" : unreadCount}</span>
    </span>
  );
}
