import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postcssCustomMedia from "postcss-custom-media";
import { build, createServer, type InlineConfig } from "vite";
import { expect, it } from "vitest";
import customMedia from "../src/index";

const cases: { name: string; css: InlineConfig["css"]; query: RegExp }[] = [
  {
    name: "PostCSS",
    css: { postcss: { plugins: [postcssCustomMedia()] } },
    query: /@media\s*\(min-width:\s*800px\)/,
  },
  {
    name: "Lightning CSS",
    css: {
      transformer: "lightningcss",
      lightningcss: {
        drafts: { customMedia: true },
        targets: { chrome: 120 << 16 },
      },
    },
    query: /@media\s*\(width\s*>=\s*800px\)/,
  },
];

it.each(cases)("expands custom media in development and production with $name", async ({
  css, query,
}) => {
  const root = await mkdtemp(join(tmpdir(), "vite-custom-media-"));

  try {
    await Promise.all([
      writeFile(join(root, "index.html"), '<link rel="stylesheet" href="/main.css">'),
      writeFile(join(root, "main.css"), '@import "./base.css";\n@media (--wide) { .example { color: red; } }'),
      writeFile(join(root, "base.css"), ".example { display: block; }"),
    ]);

    const config: InlineConfig = {
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [customMedia({ wide: "(min-width: 800px)" })],
      css,
      build: { write: false, cssMinify: false },
    };
    const result = await build(config);
    const asset = [result].flat().flatMap((output) =>
      "output" in output ? output.output : [],
    ).find((file) => file.type === "asset" && file.fileName.endsWith(".css"));

    expect(asset?.source).toMatch(query);
    expect(asset?.source).not.toContain("(--wide)");
    expect(asset?.source).toContain("display: block");

    const server = await createServer({
      ...config,
      server: { middlewareMode: true, ws: false },
    });
    try {
      const transformed = await server.transformRequest("/main.css?direct");
      expect(transformed?.code).toMatch(query);
      expect(transformed?.code).not.toContain("(--wide)");
    } finally {
      await server.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
