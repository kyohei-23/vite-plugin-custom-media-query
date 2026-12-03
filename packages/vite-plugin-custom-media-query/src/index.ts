import { parse } from "postcss";
import type { Plugin } from "vite";
import type { PluginOption } from "./options";

function injectCssLine(code: string, additionalLine: string): string {
  if (!/@import/i.test(code)) {
    return additionalLine + code;
  }

  // Keep @import rules first, without mistaking semicolons in URLs or later
  // declarations for the end of the import.
  const lastImport = parse(code).nodes.findLast(
    (node) => node.type === "atrule" && node.name.toLowerCase() === "import",
  );
  const end = lastImport?.source?.end?.offset;
  if (end === undefined) {
    return additionalLine + "\n" + code;
  }

  const before = code.slice(0, end);
  const separator = before.endsWith(";") ? "\n" : ";\n";
  return before + separator + additionalLine + code.slice(end);
}

if ( import.meta.vitest ){
  const { it, expect } = import.meta.vitest;
  it("injectCssLine inserts at the top if no @import", () => {
    const code = `
body {
  margin: 0;
}`;
    const additionalLine = `@custom-media --pc (width > 1200px);`;
    const result = injectCssLine(code, additionalLine);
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
  const result = injectCssLine(code, additionalLine);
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
    const result = injectCssLine(code, additionalLine);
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
    const result = injectCssLine(code, additionalLine);
    const expected = `
@import url('no-semicolon.css');@import url('another.css');
@custom-media --pc (width > 1200px);body {margin: 0;}`; //\n inserted line break after last @import statement.
    expect(result).toBe(expected);
  })
}

// Vite adds ?direct when serving a stylesheet requested by a <link>.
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
          return {
            code: injectCssLine(code, additionalLine),
          }
        }
      },
    },
  };
};

export default customMediaPlugin;
