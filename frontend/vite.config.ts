import {defineConfig} from "vite";
import {fileURLToPath} from "node:url";
export default defineConfig({root:fileURLToPath(new URL(".",import.meta.url)),server:{port:5173,strictPort:true,proxy:{"/api":{target:`http://127.0.0.1:${process.env.PORT||4000}`,changeOrigin:false}}},build:{outDir:"../dist",emptyOutDir:true}});
