import "@vitest/coverage/jsdom"
import { describe, it, expect } from "vitest"
import * as dom from "@testing-library/dom"

// Extend expect with dom-testing-library matchers
global.expect = expect.extend({
  toBeInTheDocument(element: HTMLElement) {
    const isInDocument = document.body.contains(element)
    if (isInDocument) {
      return { pass: true, message: "element is in the document" }
    }
    return {
      pass: false,
      message: `element is not in the document`,
    }
  },
  toHaveAttribute(attr: string, value: string) {
    return {
      pass: false,
      message: "toHaveAttribute not fully implemented",
    }
  },
})
import { expect } from "vitest"

// Register chai dom matchers
import "./chai-extra"

// Extend expect with chai dom matchers
declare global {
  namespace chai {
    interface Assertion {
      toBeInTheDocument(): void
      toHaveAttribute(attr: string, value?: string): void
    }
  }
}