// Recreate the toolbar icons from the project's own SVG. Development only.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try {
    const page=await browser.newPage();
    const svg=fs.readFileSync(path.join(root,'src','leaf.svg'),'utf8');
    for (const size of [16,32,48,128]) {
      await page.setViewportSize({width:size,height:size});
      await page.setContent('<style>body{margin:0}svg{width:100%;height:100%}</style>'+svg);
      await page.screenshot({omitBackground:true,path:path.join(root,'extension','leaf'+size+'.png')});
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
