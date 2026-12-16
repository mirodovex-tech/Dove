import ts from '../../frontend/node_modules/typescript/lib/typescript.js';
import {readdirSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url));
const rows=[];
function walk(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){
 const filename=path.join(dir,entry.name);
 if(entry.isDirectory()){if(!['swishyui','swishy-motion','data','swishy'].includes(entry.name))walk(filename);continue;}
 if(!/\.[jt]sx?$/.test(entry.name))continue;
 const source=ts.createSourceFile(filename,readFileSync(filename,'utf8'),ts.ScriptTarget.Latest,true,filename.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.JS);
 function visit(node){
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   const tag=node.tagName.getText(source),attrs=node.attributes.properties;
   const attr=name=>attrs.find(a=>ts.isJsxAttribute(a)&&a.name.getText(source)===name);
   const literal=name=>{const a=attr(name);return a?.initializer&&ts.isStringLiteral(a.initializer)?a.initializer.text:null;};
   if(tag==='button'||tag==='Button'||literal('role')==='button')rows.push({file:path.relative(root,filename),line:source.getLineAndCharacterOfPosition(node.getStart()).line+1,tag,type:literal('type')??'dynamic or implicit',ariaLabel:literal('aria-label'),hasClickHandler:Boolean(attr('onClick')),hasDisabledControl:Boolean(attr('disabled'))||Boolean(attr('aria-disabled')),testCoverage:'Inventory only: flow coverage requires browser/regression evidence; not every individual button has been exercised.'});
  }
  ts.forEachChild(node,visit);
 }
 visit(source);
}}
walk(path.join(root,'frontend/src'));
mkdirSync(path.join(root,'docs/security'),{recursive:true});
writeFileSync(path.join(root,'docs/security/button-inventory.json'),JSON.stringify({scope:'Static first-party JSX button declarations; dynamic/generated scene controls not covered.',totalDeclarations:rows.length,buttons:rows},null,2)+'\n');
console.log('Button declarations inventoried:',rows.length);
