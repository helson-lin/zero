const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

type SvgNode = readonly [
  tag: string,
  attributes: Readonly<Record<string, string>>,
  children?: ReadonlyArray<SvgNode>,
];

// Preload scripts share the page's CSP, so HTML sinks such as innerHTML throw on pages that
// require Trusted Types (Google Chat, Gmail). Building nodes directly needs no policy.
export function createSvg(
  document: Document,
  [tag, attributes, children = []]: SvgNode,
): SVGElement {
  const element = document.createElementNS(SVG_NAMESPACE, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  for (const child of children) element.appendChild(createSvg(document, child));
  return element;
}

type IconData = ReadonlyArray<readonly [string, Readonly<Record<string, string | number>>]>;

export function createIcon(document: Document, icon: IconData, size = 16): SVGElement {
  const dimension = String(size);
  const svg = createSvg(document, [
    "svg",
    {
      viewBox: "0 0 24 24",
      width: dimension,
      height: dimension,
      fill: "none",
      "aria-hidden": "true",
    },
  ]);
  for (const [tag, attributes] of icon) {
    const element = document.createElementNS(SVG_NAMESPACE, tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key === "key") continue;
      const attribute = key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
      element.setAttribute(attribute, key === "strokeWidth" ? "2" : String(value));
    }
    svg.appendChild(element);
  }
  return svg;
}
