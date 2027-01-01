import { Text } from "@earendil-works/elanor-react";
import { formatTime } from "@earendil-works/pi-roam/v1";
import {
  ErrorLine,
  PickRow,
  RowList,
  useAction,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import type { Every, ReviewKind } from "./contract.ts";
import { messages } from "./messages.ts";

export const REVIEW_READ = ["every", "ranAt"] as const;

const AS_DATE = { dateStyle: "medium" } as const;

export const ReviewSettings = ({
  held,
  readOnly,
}: ThingSettingsProps<typeof ReviewKind, typeof REVIEW_READ>) => {
  const { t } = useMessages(messages);
  const action = useAction(held);
  const { every, ranAt } = held.data;
  const edit = readOnly ? undefined : held.can.edit;
  const options: readonly { readonly value: Every; readonly label: string }[] = [
    { value: "off", label: t("reviewOff") },
    { value: "weekly", label: t("reviewWeekly") },
    { value: "monthly", label: t("reviewMonthly") },
  ];
  const pick = (next: Every) => {
    void action.run((ctx) => edit?.setEvery({ every: next }, ctx));
  };
  return (
    <RowList>
      <PickRow<Every>
        description={t("reviewHelp")}
        label={t("review")}
        options={options}
        presentation="dropdown"
        value={every}
        {...(edit === undefined ? {} : { onPick: pick })}
      />
      {ranAt === 0 ? null : <Text>{t("reviewLast", formatTime(ranAt, AS_DATE))}</Text>}
      {action.error === undefined ? null : <ErrorLine text={action.error} />}
    </RowList>
  );
};
