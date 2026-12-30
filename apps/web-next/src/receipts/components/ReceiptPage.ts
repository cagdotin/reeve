import type { CategoryGroup } from "@reeve/contract";
import type { Receipt, ReceiptStatus } from "@reeve/contract/catalog";
import { receiptStage } from "@reeve/contract/receipts";
import type { ReceiptStage } from "@reeve/contract/receipts";
import { Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Circle, CircleCheck, CircleDot, Ellipsis, Trash2 } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { day, money } from "#books/format";
import { ListCategories } from "#categories/queries/ListCategories";
import { goToRoute } from "#navigation";
import { ListPayees } from "#payees/queries/ListPayees";
import { ListItemCategories } from "#products/queries/ListItemCategories";
import { ListProducts } from "#products/queries/ListProducts";
import { SuggestProducts } from "#products/queries/SuggestProducts";
import { AssignProduct } from "#products/services/AssignProduct";
import { CreateProduct } from "#products/services/CreateProduct";
import { RejectAlias } from "#products/services/RejectAlias";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { receiptTarget } from "../deletion.ts";
import { liveStatus, nextStep, STEPS } from "../progress.ts";
import { GetReceipt } from "../queries/GetReceipt.ts";
import { SplitPreview as SplitPreviewQuery } from "../queries/SplitPreview.ts";
import { SuggestMatches } from "../queries/SuggestMatches.ts";
import { AddAdjustment } from "../services/AddAdjustment.ts";
import { AddLines } from "../services/AddLines.ts";
import { ApplyReceipt } from "../services/ApplyReceipt.ts";
import { AttachPhotos } from "../services/AttachPhotos.ts";
import { DeleteAdjustment } from "../services/DeleteAdjustment.ts";
import { DeleteLines } from "../services/DeleteLines.ts";
import { DeletePhoto } from "../services/DeletePhoto.ts";
import { DeleteReceipt } from "../services/DeleteReceipt.ts";
import { LinkPayment } from "../services/LinkPayment.ts";
import { ReorderLines } from "../services/ReorderLines.ts";
import { UnlinkPayment } from "../services/UnlinkPayment.ts";
import { UpdateAdjustment } from "../services/UpdateAdjustment.ts";
import { UpdateLine } from "../services/UpdateLine.ts";
import { UpdateReceipt } from "../services/UpdateReceipt.ts";
import { CategoriesStep } from "./CategoriesStep.ts";
import { DeleteReceiptDialog } from "./DeleteReceipt.ts";
import { Lines } from "./Lines.ts";
import { Payments } from "./Payments.ts";
import { Photos } from "./Photos.ts";
import { ReceiptHeader } from "./ReceiptHeader.ts";
import { Reckoning } from "./Reckoning.ts";
import { SplitPreview } from "./SplitPreview.ts";

const StepSchema = Schema.Literals(["balance", "match", "categorize", "apply"]);

type Step = typeof StepSchema.Type;

const STEP_ITEMS = {
  balance: Html.ref("BalanceStep", "li"),
  match: Html.ref("MatchStep", "li"),
  categorize: Html.ref("CategorizeStep", "li"),
  apply: Html.ref("ApplyStep", "li"),
};

const ReceiptPageMessage = UiSchema.TaggedEnum({
  Retotaled: { line: Schema.String, total: Schema.NullOr(Schema.Finite) },
  ClickedStep: { step: StepSchema },
  ClickedDelete: {},
  ClosedDelete: {},
  DeletedReceipt: {},
});

const ReceiptPageDefinition = Html.component({
  name: "ReceiptPage",
  props: Schema.Struct({ route: AppRoute.subset(["Receipt"]) }),
  model: Schema.Struct({
    live: Schema.Record(Schema.String, Schema.Finite),
    deleting: Schema.Boolean,
  }),
  message: ReceiptPageMessage,
  reads: { book: OpenBook },
  queries: {
    receipt: {
      query: GetReceipt,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.route.params.receipt },
      }),
    },
    groups: { query: ListCategories, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
    itemCategories: {
      query: ListItemCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
});

const ACTIONS: Record<ReceiptStage, { readonly step: Step; readonly label: string } | null> = {
  balance: { step: "balance", label: "See what's off" },
  match: { step: "match", label: "Find the payment" },
  categorize: { step: "categorize", label: "See the lines" },
  apply: { step: "apply", label: "Review the split" },
  finished: null,
};

interface Standing {
  readonly receipt: Receipt;
  readonly status: ReceiptStatus;
}

const Headline = ReceiptPageDefinition.fragment((h, { receipt, status }: Standing) => {
  const { book } = h.reads;
  const next = nextStep(status, receipt.total, (amount) => money(book, amount));
  const nothingToPay = receipt.total === 0 && next.stage === "match";
  const action = status.lineCount === 0 || nothingToPay ? null : ACTIONS[next.stage];

  return h.div.class("flex flex-wrap items-start justify-between gap-x-6 gap-y-2").children(
    h.div
      .class("grid min-w-0 gap-0.5")
      .children(
        h.h2
          .class(
            cn(
              "flex items-center gap-1.5 text-xl leading-7 font-medium tabular-nums",
              next.stage === "balance" && status.lineCount > 0 && "text-warning-foreground",
            ),
          )
          .children(
            next.stage === "finished" ? Icon(h, CircleCheck, "size-5 shrink-0 text-success") : null,
            next.label,
          ),
        h.p.class("text-[13px] text-muted-foreground").children(next.detail),
      ),
    h.div
      .class(
        "flex items-start gap-4 @max-md:w-full @max-md:flex-row-reverse @max-md:justify-between",
      )
      .children(
        action === null
          ? null
          : Button(h, { variant: "outline" })
              .on("click", ReceiptPageMessage.ClickedStep({ step: action.step }))
              .children(action.label),
        h.div.class("grid gap-0.5 @md:justify-items-end").children(
          Money(h, book, {
            amount: receipt.total,
            tone: "none",
            class: "text-xl leading-7 font-medium",
          }),
          h.span
            .class("truncate text-xs text-muted-foreground")
            .children(`${receipt.payee ?? "No store"} · ${day(book, receipt.date)}`),
        ),
      ),
  );
});

const stepMark = (done: boolean, current: boolean) => {
  if (done) {
    return CircleCheck;
  }

  return current ? CircleDot : Circle;
};

const Steps = ReceiptPageDefinition.fragment((h, status: ReceiptStatus) => {
  const stage = receiptStage(status);

  return h.ol
    .class("grid grid-cols-2 gap-1 @2xl:grid-cols-4")
    .attr("aria-label", "Steps")
    .children(
      STEPS.map((step) => {
        const done = status[step.flag];
        const current = stage === step.stage;

        return h.li.key(step.stage).children(
          Button(h, {
            variant: "outline",
            class: cn(
              "w-full justify-start gap-1.5 font-normal",
              !done && !current && "text-muted-foreground",
              current && "border-ring",
            ),
          })
            .on("click", ReceiptPageMessage.ClickedStep({ step: step.stage }))
            .children(
              Icon(
                h,
                stepMark(done, current),
                cn(
                  "size-3.5 shrink-0 opacity-100",
                  done ? "text-success" : "text-muted-foreground",
                ),
              ),
              h.span.class("truncate").children(done ? step.done : step.open),
            ),
        );
      }),
    );
});

const Summary = ReceiptPageDefinition.fragment((h, { receipt, status }: Standing) =>
  h.section
    .class("grid gap-3 rounded-xl border bg-card p-3")
    .attr("aria-label", "Summary")
    .children(
      Headline(h, { receipt, status }),
      Steps(h, status),
      ReceiptHeader(h, { props: { receipt } }),
      receipt.photos.length === 0 ? Photos(h, { props: { receipt } }) : null,
    ),
);

const FINISHING = [
  { step: "balance", flag: "balanced", title: "Does it add up" },
  { step: "match", flag: "matched", title: "Tied to its payment" },
  { step: "categorize", flag: "categorized", title: "Every line categorized" },
  { step: "apply", flag: "applied", title: "Applied to the transaction" },
] as const;

const ApplyStep = ReceiptPageDefinition.fragment((h, receipt: Receipt) => {
  const { lines, payments, total } = receipt;

  const ready =
    lines.length > 0 &&
    lines.every(({ effectiveBudgetCategoryId }) => effectiveBudgetCategoryId !== null);

  return h.div.class("grid gap-2").children(
    payments.length === 0
      ? h.p
          .class("text-xs text-muted-foreground")
          .children(
            total === 0
              ? "No transaction to split."
              : "Link the transaction that paid it, then apply the receipt to split it by budget category.",
          )
      : null,
    payments.map((payment) =>
      SplitPreview(h, {
        key: payment.transactionId,
        props: {
          receipt: receipt.id,
          payment,
          several: payments.length > 1,
          automatic: receipt.autoApplied,
          ready,
        },
      }),
    ),
  );
});

const Finishing = ReceiptPageDefinition.fragment(
  (h, { receipt, status }: Standing, groups: readonly CategoryGroup[]) => {
    const stage = receiptStage(status);

    const contents = {
      balance: () => Reckoning(h, { props: { receipt, status } }),
      match: () => Payments(h, { props: { receipt } }),
      categorize: () => CategoriesStep(h, { props: { receipt, groups } }),
      apply: () => ApplyStep(h, receipt),
    };

    return h.ol
      .class("rounded-xl border bg-card p-3")
      .attr("aria-label", "Finishing this receipt")
      .children(
        FINISHING.map(({ flag, step, title }, index) => {
          const last = step === "apply";

          return h.li
            .key(step)
            .ref(STEP_ITEMS[step])
            .class("grid scroll-mt-3 grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3")
            .children(
              h.div
                .class("flex flex-col items-center")
                .children(
                  status[flag]
                    ? h.span
                        .attrs({ role: "img", "aria-label": "Done" })
                        .children(Icon(h, CircleCheck, "size-5 shrink-0 text-success"))
                    : h.span
                        .class(
                          "flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] tabular-nums",
                          stage === step ? "border-ring font-medium" : "text-muted-foreground",
                        )
                        .children(String(index + 1)),
                  last
                    ? null
                    : h.span.class("mt-1 w-px flex-1 bg-border").attr("aria-hidden", "true"),
                ),
              h.section
                .class(cn("grid min-w-0 gap-2", !last && "pb-5"))
                .attr("aria-label", title)
                .children(
                  h.h3.class("flex h-5 items-center text-[13px] font-medium").children(title),
                  contents[step](),
                ),
            );
        }),
      );
  },
);

const ReceiptMenu = ReceiptPageDefinition.fragment((h) =>
  Menu(h, {
    key: "receipt-actions",
    align: "end",
    disabled: !isLoaded(h.queries.receipt),
    groups: [
      {
        id: "delete",
        items: [{ value: "delete", label: "Delete receipt…", icon: Trash2, danger: true }],
      },
    ],
    onPick: () => ReceiptPageMessage.ClickedDelete(),
    trigger: (trigger) =>
      trigger({
        element: Button(h, { size: "icon", variant: "ghost" })
          .attr("aria-label", "Receipt actions")
          .children(Icon(h, Ellipsis)),
      }),
  }),
);

export const ReceiptPageNoDeps = ReceiptPageDefinition.make({
  init: () => ({ live: {}, deleting: false }),
  update: {
    Retotaled: ($, { line, total }) => {
      const { [line]: _settled, ...live } = $.model.live;

      return $.evolve({ live: () => (total === null ? live : { ...live, [line]: total }) });
    },
    ClickedStep: ($, { step }) =>
      $.run(
        HtmlCommand.scrollIntoView(STEP_ITEMS[step], () => Component.noop, {
          behavior: "smooth",
          block: "center",
        }),
      ),
    ClickedDelete: ($) => $.evolve({ deleting: true }),
    ClosedDelete: ($) => $.evolve({ deleting: false }),
    DeletedReceipt: ($) => $.run(goToRoute(AppRoute.Receipts())),
  },
  view: (h, { deleting, live }) => {
    const { receipt: result } = h.queries;
    const loaded = AsyncResult.value(result);
    const groups = AsyncResult.getOrElse(h.queries.groups, () => []);
    const itemCategories = AsyncResult.getOrElse(h.queries.itemCategories, () => []);

    return Page(h, {
      title: Option.match(loaded, {
        onNone: () => "",
        onSome: ({ payee }) => payee ?? "No store",
      }),
      actions: ReceiptMenu(h),
      children: [
        QueryBody(h, result, (receipt) => {
          const standing = { receipt, status: liveStatus(receipt, live) };
          const photographed = receipt.photos.length > 0;

          return h.div
            .class(
              photographed
                ? "grid items-start gap-3 @5xl:grid-cols-[minmax(0,1fr)_20rem]"
                : "grid gap-3",
            )
            .children(
              h.div.class("contents @5xl:grid @5xl:min-w-0 @5xl:gap-3").children(
                h.div.class("order-1 min-w-0").children(Summary(h, standing)),
                h.div.class("order-3 min-w-0").children(
                  Lines(h, {
                    props: { receipt, groups, itemCategories },
                    onEmit: {
                      Retotaled: ({ line, total }) => ReceiptPageMessage.Retotaled({ line, total }),
                    },
                  }),
                ),
                h.div.class("order-4 min-w-0").children(Finishing(h, standing, groups)),
              ),
              photographed
                ? h.div
                    .class("order-2 min-w-0 @5xl:sticky @5xl:top-[calc(var(--sticky-top)+0.75rem)]")
                    .children(Photos(h, { props: { receipt } }))
                : null,
            );
        }),
        deleting && Option.isSome(loaded)
          ? DeleteReceiptDialog(h, {
              props: { target: receiptTarget(loaded.value) },
              onEmit: {
                Closed: () => ReceiptPageMessage.ClosedDelete(),
                Deleted: () => ReceiptPageMessage.DeletedReceipt(),
              },
            })
          : null,
      ],
    });
  },
});

const receiptLayer = Layer.mergeAll(
  AddAdjustment.layer,
  AddLines.layer,
  ApplyReceipt.layer,
  AssignProduct.layer,
  AttachPhotos.layer,
  CreateProduct.layer,
  DeleteAdjustment.layer,
  DeleteLines.layer,
  DeletePhoto.layer,
  DeleteReceipt.layer,
  GetReceipt.layer,
  LinkPayment.layer,
  ListCategories.layer,
  ListItemCategories.layer,
  ListPayees.layer,
  ListProducts.layer,
  RejectAlias.layer,
  ReorderLines.layer,
  SplitPreviewQuery.layer,
  SuggestMatches.layer,
  SuggestProducts.layer,
  UnlinkPayment.layer,
  UpdateAdjustment.layer,
  UpdateLine.layer,
  UpdateReceipt.layer,
);

export const ReceiptPage = ReceiptPageNoDeps.pipe(Component.provide(receiptLayer));
