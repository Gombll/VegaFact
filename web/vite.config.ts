import tailwindcss from '@tailwindcss/postcss';
import vinext from 'vinext';
import { defineConfig } from 'vite';
export default defineConfig({
 // Password sign-in always; VEGA_DEPLOYMENT=cloud at build time only changes the wording ("en este equipo").
 define: {'process.env.NEXT_PUBLIC_VEGA_LOCAL': JSON.stringify('1'), 'process.env.NEXT_PUBLIC_VEGA_CLOUD': JSON.stringify(process.env.VEGA_DEPLOYMENT === 'cloud' ? '1' : '')},
 css:{postcss:{plugins:[tailwindcss()]}},
 server:{host:'127.0.0.1',port:3000,strictPort:true,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/data/**','**/backups/**','**/tmp/**']}},
 plugins:[vinext()],
});
