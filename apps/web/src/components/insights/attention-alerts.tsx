import { Button } from "@reeve/ui/components/button";
import { PageAlert } from "@/components/page-alert";

export interface AttentionCheck {
  readonly id: string;
  readonly count: number;
  readonly open: string;
  readonly done: string;
  readonly title?: string;
}

export const AttentionAlerts = <Item extends AttentionCheck>({
  items,
  isActive,
  onChoose,
}: {
  items: readonly Item[];
  isActive: (item: Item) => boolean;
  onChoose: (item: Item) => void;
}) =>
  items
    .filter((item) => item.count > 0)
    .map((item) => {
      const active = isActive(item);
      const name = `${item.count} ${item.open}`;

      return (
        <PageAlert
          key={item.id}
          variant="warning"
          title={name}
          action={
            <Button
              variant="ghost"
              aria-pressed={active}
              aria-label={name}
              title={item.title}
              onClick={() => {
                onChoose(item);
              }}
            >
              {active ? "Show all" : "Show"}
            </Button>
          }
        />
      );
    });
