// Puts the page, its style and its script into one file that works without a server or a network.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const { outputFiles } = await build({
  entryPoints: ["src/app.ts"],
  bundle: true,
  minify: true,
  target: "es2022",
  write: false,
});
const script = outputFiles[0].text.replaceAll("</script", "<\\/script");
const style = await readFile("src/style.css", "utf8");
const page = await readFile("src/index.html", "utf8");
await mkdir("dist", { recursive: true });
await writeFile(
  "dist/index.html",
  page.replace("/* style */", () => style).replace("/* script */", () => script),
);
console.log("Open dist/index.html in a browser.");
