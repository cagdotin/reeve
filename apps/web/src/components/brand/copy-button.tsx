import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@reeve/ui/components/button";

export const useCopy = () => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return (): void => undefined;
    }

    const timer = setTimeout(() => {
      setCopied(false);
    }, 1500);

    return () => {
      clearTimeout(timer);
    };
  }, [copied]);

  const copy = (text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
    });
  };

  return { copied, copy };
};

export const CopyButton = ({ text, children }: { text: string; children: ReactNode }) => {
  const { copied, copy } = useCopy();

  return (
    <Button
      variant="ghost"
      onClick={() => {
        copy(text);
      }}
    >
      {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
      {copied ? "Copied" : children}
    </Button>
  );
};
