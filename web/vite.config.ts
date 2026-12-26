import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The built page may load only its own files and talk only to our Supabase project.
const csp = [
  "default-src 'self'",
  "connect-src 'self' https://bubwrjrgildozbfuozxw.supabase.co",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

export default defineConfig({
  base: "./", // works at any address, for example /jarvis/ on GitHub Pages
  plugins: [
    react(),
    {
      name: "csp",
      apply: "build",
      transformIndexHtml: () => [{
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: csp },
        injectTo: "head-prepend",
      }],
    },
  ],
});
