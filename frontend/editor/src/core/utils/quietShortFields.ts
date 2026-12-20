// The single-line fields people type into, as opposed to buttons, boxes and sliders.
const SHORT_FIELD_TYPES = new Set([
  "text",
  "search",
  "number",
  "email",
  "url",
  "tel",
]);

/**
 * No spelling, grammar or writing suggestions, and no list of earlier entries,
 * in single-line fields: search and find boxes, page numbers, zoom, names. Their
 * pop-ups covered the field and offered nothing useful. A field where people
 * write (a form's text, a comment) says so with spellCheck and is left alone,
 * as are text areas and editable text, which always are.
 */
export function installQuietShortFields(
  target: Document = document,
): () => void {
  const onFocus = (event: FocusEvent) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement)) return;
    if (!SHORT_FIELD_TYPES.has(field.type) || field.hasAttribute("spellcheck"))
      return;
    field.setAttribute("spellcheck", "false");
    field.setAttribute("writingsuggestions", "false");
    if (!field.hasAttribute("autocomplete")) field.autocomplete = "off";
  };
  target.addEventListener("focusin", onFocus, true);
  return () => target.removeEventListener("focusin", onFocus, true);
}
