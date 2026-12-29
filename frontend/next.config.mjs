const dev = process.env.NODE_ENV === "development";
export default dev
  ? { async rewrites() { return ["api", "files", "models"].map(p => ({ source: `/${p}/:path*`, destination: `http://127.0.0.1:8765/${p}/:path*` })); } }
  : { output: "export", trailingSlash: true };
