import MagicString from "magic-string";
import { parse } from "postcss";
import type { Plugin } from "vite";
import type { PluginOption } from "./options";

function injectCssLine(code: string, additionalLine: string): MagicString {
  const css = new MagicString(code);
  if (!additionalLine) return css;
  if (!/@import/i.test(code)) return css.prepend(additionalLine);

  // A semicolon inside a URL can look like the end of an import.
  const lastImport = parse(code).nodes.findLast(
    (node) => node.type === "atrule" && node.name.toLowerCase() === "import",
  );
  const end = lastImport?.source?.end?.offset;
  if (end === undefined) return css.prepend(additionalLine);

  const separator = code[end - 1] === ";" ? "\n" : ";\n";
  return css.appendLeft(end, separator + additionalLine);
}

if ( import.meta.vitest ){
  const { it, expect } = import.meta.vitest;
  it("injectCssLine inserts at the top if no @import", () => {
    const code = `
body {
  margin: 0;
}`;
    const additionalLine = `@custom-media --pc (width > 1200px);`;
    const result = injectCssLine(code, additionalLine).toString();
    expect(result.startsWith(additionalLine)).toBe(true);
  })

  it("injectCssLine inserts after @import", () => {
    const code = `
@import "modern-normalize";
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

body {
  margin: 0;
}`;
  const additionalLine = `@custom-media --pc (width > 1200px);`;
  const result = injectCssLine(code, additionalLine).toString();
  const expected = `
@import "modern-normalize";
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
@custom-media --pc (width > 1200px);

body {
  margin: 0;
}`;
    expect(result).toBe(expected);
  })

  it("injectCssLine works with complex @import", () => {
    const code = `
@import url('fineprint.css') print;
@import url('bluish.css') projection, tv;
@import url('custom.css') screen and (min-width: 900px);

body {
  margin: 0;
}`;
    const additionalLine = `@custom-media --pc (width > 1200px);`;
    const result = injectCssLine(code, additionalLine).toString();
    const expected = `
@import url('fineprint.css') print;
@import url('bluish.css') projection, tv;
@import url('custom.css') screen and (min-width: 900px);
@custom-media --pc (width > 1200px);

body {
  margin: 0;
}`;
    expect(result).toBe(expected);
  })

  it("injectCssLine works within no break css", () => {
    const code = `
@import url('no-semicolon.css');@import url('another.css');body {margin: 0;}`;
    const additionalLine = `@custom-media --pc (width > 1200px);`;
    const result = injectCssLine(code, additionalLine).toString();
    const expected = `
@import url('no-semicolon.css');@import url('another.css');
@custom-media --pc (width > 1200px);body {margin: 0;}`; //\n inserted line break after last @import statement.
    expect(result).toBe(expected);
  })

  it("maps CSS after an injected definition back to its original line", () => {
    const code = '@import "./base.css";\nbody { margin: 0; }';
    const css = injectCssLine(code, "@custom-media --pc (width > 1200px);");
    const map = css.generateDecodedMap({ source: "style.css", includeContent: true, hires: "boundary" });

    expect(css.toString()).toBe('@import "./base.css";\n@custom-media --pc (width > 1200px);\nbody { margin: 0; }');
    expect(map.sourcesContent).toEqual([code]);
    expect(map.mappings[2]).toContainEqual([0, 0, 1, 0]);
  })
}

const cssId = /\.css(?:$|\?(?:[^#]*&)?direct(?:[=&]|$))/;

const customMediaPlugin = (options: PluginOption): Plugin => {
  const additionalLine = Object.entries(options)
    .map(([key, value]) => `@custom-media --${key} ${value};`)
    .join("");

  return {
    name: "vite-plugin-custom-media-query",
    enforce: "pre",
    transform: {
      filter: {
        id: cssId
      },
      handler(code, id){
        if (cssId.test(id)) {
          const css = injectCssLine(code, additionalLine);
          if (!css.hasChanged()) return;
          return {
            code: css.toString(),
            map: css.generateMap({ source: id, includeContent: true, hires: "boundary" }),
          };
        }
      },
    },
  };
};

export default customMediaPlugin;
