import { cn } from "@reeve/ui/lib/utils";
import { useBook } from "@/lib/book";

export const Money = ({
  amount,
  tone = "sign",
  className,
  label,
}: {
  amount: number;
  tone?: "sign" | "balance" | "none";
  className?: string;
  label?: string;
}) => {
  const { format } = useBook();

  return (
    <span
      aria-label={label === undefined ? undefined : `${label}: ${format(amount)}`}
      className={cn(
        "tabular-nums",
        tone !== "none" && amount < 0 && "text-destructive-foreground",
        tone === "balance" && amount > 0 && "text-success-foreground",
        tone === "balance" && amount === 0 && "text-muted-foreground",
        className,
      )}
    >
      {format(amount)}
    </span>
  );
};
