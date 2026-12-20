import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installQuietShortFields } from "@app/utils/quietShortFields";

let uninstall: () => void;
beforeEach(() => {
  uninstall = installQuietShortFields();
});
afterEach(() => {
  uninstall();
  document.body.innerHTML = "";
});

const field = (html: string) => {
  document.body.innerHTML = html;
  const element = document.body.firstElementChild as HTMLElement;
  element.focus();
  return element;
};

describe("installQuietShortFields", () => {
  it("turns suggestions and earlier entries off in a search box", () => {
    const search = field('<input type="text" placeholder="Find">');

    expect(search.getAttribute("spellcheck")).toBe("false");
    expect(search.getAttribute("writingsuggestions")).toBe("false");
    expect(search.getAttribute("autocomplete")).toBe("off");
  });

  it("covers page-number and zoom boxes", () => {
    expect(field('<input type="number">').getAttribute("spellcheck")).toBe(
      "false",
    );
    expect(field("<input>").getAttribute("spellcheck")).toBe("false");
  });

  it("leaves a field where people write, and its own autocomplete", () => {
    expect(
      field('<input type="text" spellcheck="true">').getAttribute(
        "writingsuggestions",
      ),
    ).toBeNull();
    expect(
      field('<input type="email" autocomplete="email">').getAttribute(
        "autocomplete",
      ),
    ).toBe("email");
  });

  it("leaves text areas and editable text", () => {
    expect(field("<textarea></textarea>").hasAttribute("spellcheck")).toBe(
      false,
    );
    expect(
      field('<div contenteditable="true" tabindex="0"></div>').hasAttribute(
        "spellcheck",
      ),
    ).toBe(false);
  });
});
