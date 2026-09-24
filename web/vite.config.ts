import tailwindcss from '@tailwindcss/postcss';
import vinext from 'vinext';
import { defineConfig } from 'vite';
export default defineConfig({
 define: {'process.env.NEXT_PUBLIC_VEGA_LOCAL': JSON.stringify('1')},
 css:{postcss:{plugins:[tailwindcss()]}},
 server:{host:'127.0.0.1',port:3000,strictPort:true,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/data/**','**/backups/**','**/tmp/**']}},
 plugins:[vinext()],
});
