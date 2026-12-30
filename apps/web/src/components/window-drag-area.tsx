import { cn } from "@reeve/ui/lib/utils";

export const WindowDragArea = ({ className }: { className?: string }) => (
  <div
    aria-hidden
    className={cn("fixed inset-x-0 top-0 hidden h-10 app-drag desktop-mac:block", className)}
  />
);
