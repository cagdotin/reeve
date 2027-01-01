import { EmptyState, Text } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import styles from "./app.module.css";

export const Note = ({ text }: { readonly text: string }) => (
  <div className={styles.note} role="status">
    <Text>{text}</Text>
  </div>
);

interface ProblemProps {
  readonly title: string;
  readonly detail: string;
  readonly children?: ReactNode;
}

export const Problem = ({ title, detail, children }: ProblemProps) => (
  <div className={styles.problem} role="alert">
    <EmptyState.Root>
      <EmptyState.Body>
        <EmptyState.Copy>
          <EmptyState.Title level={2}>{title}</EmptyState.Title>
          <Text className={styles.detail}>{detail}</Text>
        </EmptyState.Copy>
        <EmptyState.Actions>{children}</EmptyState.Actions>
      </EmptyState.Body>
    </EmptyState.Root>
  </div>
);
