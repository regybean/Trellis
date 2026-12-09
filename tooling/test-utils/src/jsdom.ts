/// <reference lib="dom" />

class ResizeObserverMock {
  observe() {
    // no-op
  }
  unobserve() {
    // no-op
  }
  disconnect() {
    // no-op
  }
}
globalThis.ResizeObserver = ResizeObserverMock;

const noop = () => undefined;
const missingElementApis = {
  hasPointerCapture: () => false,
  setPointerCapture: noop,
  releasePointerCapture: noop,
  scrollIntoView: noop,
};
for (const [name, value] of Object.entries(missingElementApis)) {
  if (!(name in Element.prototype)) {
    Object.defineProperty(Element.prototype, name, {
      value,
      writable: true,
      configurable: true,
    });
  }
}
