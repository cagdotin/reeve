import { useNavigate } from "@tanstack/react-router";
import { Button } from "@reeve/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@reeve/ui/components/dialog";
import { useLeavingMutation } from "@/lib/api";
import { useBook } from "@/lib/book";
import { deleteConsequences } from "@/lib/receipt-pages";
import type { DeleteTarget } from "@/lib/receipt-pages";

export const DeleteReceiptDialog = ({
  target,
  leave = false,
  onClose,
}: {
  target: DeleteTarget | null;
  leave?: boolean;
  onClose: () => void;
}) => (
  <Dialog
    open={target !== null}
    onOpenChange={(open) => {
      if (!open) {
        onClose();
      }
    }}
  >
    <DialogPopup className="max-w-md">
      {target !== null && <DeleteForm target={target} leave={leave} onDone={onClose} />}
    </DialogPopup>
  </Dialog>
);

const DeleteForm = ({
  target,
  leave,
  onDone,
}: {
  target: DeleteTarget;
  leave: boolean;
  onDone: () => void;
}) => {
  const { id: book, formatDay } = useBook();
  const navigate = useNavigate();

  const remove = useLeavingMutation(book, "delete_receipt", async () => {
    if (leave) {
      await navigate({ to: "/receipts" });
    }
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          Delete the receipt from {target.payee ?? "no store"}, {formatDay(target.date)}?
        </DialogTitle>
        <DialogDescription render={<div className="grid gap-2" />}>
          {deleteConsequences(target).map((each) => (
            <p key={each}>{each}</p>
          ))}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button
          variant="destructive"
          loading={remove.isPending}
          onClick={() => {
            remove.mutate({ id: target.id }, { onSuccess: onDone });
          }}
        >
          Delete receipt
        </Button>
      </DialogFooter>
    </>
  );
};
