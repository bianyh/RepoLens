// Optional reproducible rebuild. The app ships the parser bundle.
const path = require("node:path");
const fs = require("node:fs");
const esbuild = require("esbuild");
const root = path.join(__dirname, "..");
const result = esbuild.buildSync({
  stdin: {
    contents:
      "export {parse as js} from '@babel/parser';export {parser as python} from '@lezer/python';export {parse as config} from 'jsonc-parser';",
    resolveDir: root,
  },
  platform: "browser",
  format: "iife",
  globalName: "LensParsers",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  bundle: true,
  minify: true,
  write: false,
  nodePaths: process.env.NODE_PATH?.split(path.delimiter) || [],
  footer: { js: "if(typeof module!=='undefined')module.exports=LensParsers;" },
});
fs.writeFileSync(
  path.join(root, "vendor/parsers.js"),
  result.outputFiles[0].contents,
);
