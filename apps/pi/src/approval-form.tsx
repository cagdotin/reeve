import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RequestFormProps } from "@earendil-works/pi-roam/v1/web";
import styles from "./app.module.css";
import type { ChangePreview } from "./contract.ts";
import { messages } from "./messages.ts";

type ApprovalFormProps = RequestFormProps<ChangePreview, { readonly allow: boolean }>;

export const ApprovalForm = (request: ApprovalFormProps) => {
  const { t } = useMessages(messages);
  const { input, canAnswer, pending } = request;
  return (
    <div className={styles.change}>
      <ul>
        {input.details.map((detail) => (
          <li key={detail}>{detail}</li>
        ))}
      </ul>
      {canAnswer ? (
        <div className={styles.answers}>
          <Button
            disabled={pending}
            hierarchy="secondary"
            onClick={() => {
              void request.answer({ allow: false });
            }}
          >
            {t("refuse")}
          </Button>
          <Button
            onClick={() => {
              void request.answer({ allow: true });
            }}
            pending={pending}
          >
            {t("approve")}
          </Button>
        </div>
      ) : null}
    </div>
  );
};
