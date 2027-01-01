import css from "./pi.css?inline";

const isDocumentWide = (rule: CSSRule) =>
  rule instanceof CSSPropertyRule || rule instanceof CSSFontFaceRule;

const sheetOf = (rules: string) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(rules);
  return sheet;
};

export const stageSheets = () => {
  const own = sheetOf(css);
  const wide = [...own.cssRules].flatMap((rule) => (isDocumentWide(rule) ? [rule.cssText] : []));
  return { own, documentWide: sheetOf(wide.join("\n")) };
};
