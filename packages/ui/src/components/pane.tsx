import type { ComponentProps, ReactNode } from "react";
import { cn } from "@reeve/ui/lib/utils";

export const PaneHeader = ({ className, ...props }: ComponentProps<"header">) => 
  (
    <header
      className={cn(
        "@container flex h-11 shrink-0 items-center gap-2 border-b px-4 text-sm",
        className,
      )}
      {...props}
    />
  )
;

export const PaneFooter = ({ className, ...props }: ComponentProps<"footer">) => 
  (
    <footer
      className={cn(
        "@container flex h-9 shrink-0 items-center gap-3 border-t px-4 text-xs text-muted-foreground",
        className,
      )}
      {...props}
    />
  )
;

export const PaneHeading = ({
  icon,
  label,
  count,
  action,
  className,
}: {
  icon?: ReactNode;
  label: ReactNode;
  count?: ReactNode;
  action?: ReactNode;
  className?: string;
}) => 
  (
    <div
      className={cn(
        "flex h-9 shrink-0 items-center gap-2 border-b bg-background ps-4 pe-2 [&_svg]:size-3.5 [&_svg]:shrink-0",
        className,
      )}
    >
      {icon}
      <span className="text-[13px] font-medium">{label}</span>
      {count !== undefined && (
        <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      )}
      {action && <span className="ms-auto flex items-center">{action}</span>}
    </div>
  )
;

export const PANE_ROW =
  "group/row relative flex h-9 items-center gap-3 border-b px-4 text-[13px] transition-colors duration-150 hover:bg-accent/60";
