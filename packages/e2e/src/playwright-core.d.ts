declare module "playwright-core/lib/coreBundle" {
  export const registry: {
    readonly registry: {
      readonly findExecutable: (name: "chromium-headless-shell") => {
        readonly executablePath: () => string | undefined;
      };
    };
  };
}
