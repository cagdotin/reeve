const isOutside = (root: ShadowRoot, event: Event) => !event.composedPath().includes(root);

const standIn = (root: ShadowRoot) => {
  const page = root.ownerDocument;
  return {
    defaultView: page.defaultView,
    documentElement: page.documentElement,
    body: page.body,
    get activeElement() {
      return root.activeElement ?? page.activeElement;
    },
    createElement: (tag: string) => page.createElement(tag),
    hasFocus: () => page.hasFocus(),
    getElementById: (id: string) => root.querySelector(`#${CSS.escape(id)}`),
    querySelector: (selector: string) => root.querySelector(selector),
    querySelectorAll: (selector: string) => root.querySelectorAll(selector),
    addEventListener: (
      type: string,
      listener: (event: Event) => void,
      options?: AddEventListenerOptions,
    ) => {
      root.addEventListener(type, listener, options);
      page.addEventListener(
        type,
        (event) => {
          if (isOutside(root, event)) {
            listener(event);
          }
        },
        options,
      );
    },
  };
};

const made = new WeakMap<ShadowRoot, ReturnType<typeof standIn>>();

export const treeDocument = (node: Node) => {
  const root = node.getRootNode();
  if (!(root instanceof ShadowRoot)) {
    return node.ownerDocument;
  }
  const kept = made.get(root) ?? standIn(root);
  made.set(root, kept);
  return kept;
};

export const pageOf = (node: Node): Element => {
  const root = node.getRootNode();
  return (root instanceof ShadowRoot ? root.querySelector(".reeve") : null) ?? document.body;
};
