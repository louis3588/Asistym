import '@testing-library/jest-dom';
import { resetRequestCaches } from '../api';

afterEach(() => resetRequestCaches());

// Jest 30's jsdom environment does not provide fetch on every supported Node
// runtime. Tests replace this placeholder with their request-specific mock.
if (typeof globalThis.fetch !== "function") {
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    writable: true,
    value: () => Promise.reject(new Error("fetch is not mocked")),
  });
}
