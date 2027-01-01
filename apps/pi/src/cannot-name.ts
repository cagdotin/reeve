// @effect-diagnostics extendsNativeError:off -- the plugin holds no Effect runtime.
export class CannotNameError extends Error {
  override readonly name = "CannotNameError";
}
