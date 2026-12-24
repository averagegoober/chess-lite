const fs=require('node:fs'),z=require('node:zlib');
const base='ChessLite/';
for(const [src,dest] of [['target/wasm32-unknown-unknown/release/chesslite.wasm','engine.bin'],['eco.json','openings.bin']]){
 const data=fs.readFileSync(src);
 fs.writeFileSync(base+dest,z.gzipSync(data,{level:9}));
}


