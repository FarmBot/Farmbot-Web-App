import { readdirSync, readFileSync, writeFileSync } from "fs";
import { Window } from "happy-dom";

const iconDir = "public/app-resources/img/icons";
const viewBox = "0 0 50 50";
// The sprite replaces the root SVG, so it can only discard known metadata.
const rootAttributes = new Set([
  "version", "xmlns", "xmlns:xlink", "xml:space", "x", "y", "viewBox", "style",
]);

// Run bun scripts/generate_icon_sprite.ts after updating the UI icons.
export const generateIconSprite = (dir = iconDir) => {
  const window = new Window();
  const parser = new window.DOMParser();
  const icons = readdirSync(dir).sort()
    .filter(name => name.endsWith(".svg") && name != "sprite.svg")
    .map(name => {
      const source = readFileSync(`${dir}/${name}`, "utf8");
      const svg = parser.parseFromString(source, "image/svg+xml").documentElement;
      // Illustrator includes empty layers and an unused stylesheet per icon.
      svg.querySelectorAll("g").forEach(group => {
        if (!group.childElementCount) { group.remove(); }
        group.removeAttribute("id");
      });
      const style = svg.querySelector("style");
      if (!style?.textContent.replace(/\.st\d+\{[^{}]*\}/g, "").trim()) {
        style?.remove();
      }
      const rootStyle = svg.getAttribute("style");
      if (svg.getAttribute("viewBox") != viewBox ||
        (rootStyle && rootStyle != `enable-background:new ${viewBox};`) ||
        svg.getAttributeNames().some(attr => !rootAttributes.has(attr)) ||
        svg.querySelector("[class], [id], style") ||
        !svg.querySelector("path, circle")) {
        throw new Error(`Expected plain 50x50 artwork in ${name}`);
      }
      const artwork = svg.innerHTML.trim().replace(/\s+/g, " ");
      return `<g id="${name.slice(0, -4)}">${artwork}</g>`;
    });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">`,
    "<style>svg>g:not(:target){display:none}</style>",
    ...icons,
    "</svg>",
    "",
  ].join("\n");
};

if (import.meta.main) {
  writeFileSync(`${iconDir}/sprite.svg`, generateIconSprite());
}
