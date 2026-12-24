// Makes one piece of the page. el("p", { class: "note" }, "Hello") makes <p class="note">Hello</p>
// Text goes in as text, never as HTML, so a record from the server can't run code here.
export function el(tag, attributes, ...children) {
  const node = document.createElement(tag);
  for (const name of Object.keys(attributes)) node.setAttribute(name, attributes[name]);
  node.append(...children);
  return node;
}
