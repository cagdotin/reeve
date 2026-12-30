import type { ComponentProps, ReactNode } from "react";
import { Button } from "@reeve/ui/components/button";
import { cn } from "@reeve/ui/lib/utils";

export const PropertyChip = ({
  set = true,
  className,
  children,
  ...props
}: ComponentProps<typeof Button> & { set?: boolean; children: ReactNode }) => 
  (
    <Button
      variant="outline"
      className={cn("bg-transparent", !set && "text-muted-foreground", className)}
      {...props}
    >
      {children}
    </Button>
  )
;
