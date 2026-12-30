import { leadingNumber } from "../fields.ts";

interface Division {
  category?: string;
  subcategory?: string;
  description?: string;
  amount?: number;
}

export interface QifTransaction {
  date?: string;
  amount?: string;
  number?: string;
  memo?: string;
  address?: string[];
  clearedStatus?: string;
  category?: string;
  subcategory?: string;
  payee?: string;
  division?: Division[];
}

type TextDetail = "date" | "amount" | "number" | "memo" | "clearedStatus";

const TEXT_DETAILS = new Map<string, TextDetail>([
  ["D", "date"],
  ["T", "amount"],
  ["N", "number"],
  ["M", "memo"],
  ["C", "clearedStatus"],
]);

const categoryOf = (value: string) => {
  const [category = "", subcategory] = value.split(":");

  return subcategory === undefined ? { category } : { category, subcategory };
};

const readDetail = (transaction: QifTransaction, division: Division, line: string): Division => {
  const code = line.charAt(0);
  const value = line.slice(1);

  switch (code) {
    case "A": {
      transaction.address = [...(transaction.address ?? []), value];

      return division;
    }

    case "P": {
      transaction.payee = value.replaceAll("&amp;", "&");

      return division;
    }

    case "L": {
      Object.assign(transaction, categoryOf(value));

      return division;
    }

    case "S": {
      return { ...division, ...categoryOf(value) };
    }

    case "E": {
      return { ...division, description: value };
    }

    case "$": {
      const amount = leadingNumber(value);
      transaction.division = [...(transaction.division ?? []), { ...division, amount }];

      return {};
    }

    default: {
      const field = TEXT_DETAILS.get(code);

      if (field === undefined) {
        throw new Error(`Unknown Detail Code: ${line[0]}`);
      }

      transaction[field] = value;

      return division;
    }
  }
};

export const qif2json = (qif: string) => {
  const [first = "", ...lines] = qif.split("\n").filter(Boolean);
  const type = /!Type:(?<type>[^$]*)$/u.exec(first.trim());

  if (type === null) {
    throw new Error(`File does not appear to be a valid qif file: ${first}`);
  }

  const transactions: QifTransaction[] = [];
  let transaction: QifTransaction = {};
  let division: Division = {};

  for (const raw of lines) {
    const line = raw.trim();

    if (line === "^") {
      transactions.push(transaction);
      transaction = {};
    } else {
      division = readDetail(transaction, division, line);
    }
  }

  if (Object.keys(transaction).length > 0) {
    transactions.push(transaction);
  }

  return { type: type.groups?.type, transactions };
};
