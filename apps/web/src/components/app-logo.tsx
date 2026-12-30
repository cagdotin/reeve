import { cn } from "@reeve/ui/lib/utils";
import mark from "../../../../docs/brand/svg/mark.svg?url";

export const AppMark = ({ className }: { className?: string }) => (
  <span
    aria-hidden
    className={cn(
      "block aspect-632/584 h-3.5 shrink-0 bg-foreground mask-contain mask-center mask-no-repeat",
      className,
    )}
    style={{ maskImage: `url("${mark}")` }}
  />
);
