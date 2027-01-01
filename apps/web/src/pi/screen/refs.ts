export class Refs {
  #count = 0;
  readonly #names = new WeakMap<Element, string>();
  readonly #elements = new Map<string, WeakRef<Element>>();

  of(element: Element) {
    const known = this.#names.get(element);
    if (known !== undefined) {
      return known;
    }
    this.#count += 1;
    const ref = `r${this.#count}`;
    this.#names.set(element, ref);
    this.#elements.set(ref, new WeakRef(element));
    return ref;
  }

  find(ref: string) {
    const element = this.#elements.get(ref)?.deref();
    return element?.isConnected === true && element.checkVisibility() ? element : undefined;
  }

  forgetGone() {
    for (const [ref, kept] of this.#elements) {
      if (kept.deref()?.isConnected !== true) {
        this.#elements.delete(ref);
      }
    }
  }
}
