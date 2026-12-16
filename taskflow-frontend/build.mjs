import esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/main.jsx"],
  bundle: true,
  minify: true,
  outfile: "dist/bundle.js",
  jsx: "automatic",
  loader: { ".js": "jsx", ".jsx": "jsx", ".css": "css" },
  define: { "process.env.NODE_ENV": '"production"' }
});

console.log("REACT_BUNDLE_READY");
