import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import sharp from 'sharp';
import JSZip from 'jszip';
import ts from 'typescript';

const require=createRequire(import.meta.url);
function load(name){
  const mod={};
  const source=readFileSync('src/lib/server/kp/'+name+'.ts','utf8');
  const js=ts.transpile(source,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true});
  new Function('exports','require',js)(mod,id=>id==='server-only'?{}:require(id));
  return mod;
}

test('В DOCX фон подписи прозрачный, синие чернила сохраняются',async()=>{
  const {transparentSignature}=load('kpSignature');
  const {fillDocxTemplate}=load('kpDocx');
  const source=await sharp(Buffer.from([255,255,255,239,240,244,20,45,158]),{raw:{width:3,height:1,channels:3}}).png().toBuffer();
  const data=await transparentSignature(source);
  const zip=new JSZip();
  zip.file('word/document.xml','<w:document><w:body><w:p><w:r><w:t>{{signature}}</w:t></w:r></w:p></w:body></w:document>');
  zip.file('[Content_Types].xml','<Types></Types>');
  const doc=await fillDocxTemplate(await zip.generateAsync({type:'nodebuffer'}),{},{headers:[],rows:[],footers:[],align:[]},[{token:'signature',data,mime:'image/png',maxWidthPt:130}],false);
  const result=await JSZip.loadAsync(doc);
  assert.match(await result.file('word/document.xml').async('string'),/w:drawing/);
  const png=await result.file('word/media/kp_img_1.png').async('nodebuffer');
  const pixels=await sharp(png).raw().toBuffer();
  assert.equal(pixels[3],0);
  assert.equal(pixels[7],0);
  assert.deepEqual([...pixels.slice(8)],[20,45,158,255]);
});
