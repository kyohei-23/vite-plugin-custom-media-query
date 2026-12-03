import MagicString from "magic-string";
import type { Plugin } from "vite";
import { PluginOption } from "./options";

/** 
 * If there is an @import statement, avoid inserting the custom media at the top.
 * CSS @import at rule's specs are...
 * @\import url;
 * @\import url layer;
 * @\import url layer(layer-name);
 * @\import url layer(layer-name) supports(supports-condition);
 * @\import url layer(layer-name) supports(supports-condition) list-of-media-queries;
 * @\import url layer(layer-name) list-of-media-queries;
 * @\import url supports(supports-condition);
 * @\import url supports(supports-condition) list-of-media-queries;
 * @\import url list-of-media-queries;
 * 
 * ja: 逆説的に考えると、`@import` で始まらない文の前のセミコロンに続く行に挿入すれば良いので、セミコロンの後に改行やスペースが入る可能性も考慮して、正規表現でマッチさせる。
 * en: Conversely, if it does not start with `@import`, insert it after the semicolon before the line, considering the possibility of newlines and spaces after the semicolon, so match it with a regular expression.
 **/ 

function injectCssLine(code: string, additionalLine: string): MagicString {
  const css = new MagicString(code);
  if (!additionalLine) return css;

  if (code.includes("@import")) {
    const importRegex = /@import.+[^\d]+;/gm;
    const matches = [...code.matchAll(importRegex)];
    const lastImport = matches.at(-1)?.[0];
    if (!lastImport) {
      return css.prepend(additionalLine + "\n");
    }
    const offset = code.indexOf(lastImport) + lastImport.length;
    return css.appendLeft(offset, "\n" + additionalLine);
  }
  return css.prepend(additionalLine);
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

const customMediaPlugin = (options: PluginOption): Plugin => {
  const additionalLine = Object.entries(options)
    .map(([key, value]) => `@custom-media --${key} ${value};`)
    .join("");

  return {
    name: "vite-plugin-custom-media-query",
    enforce: "pre",
    transform: {
      filter: {
        id: /\.css$/
      },
      handler(code, id){
        if (id.includes(".css")) {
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
