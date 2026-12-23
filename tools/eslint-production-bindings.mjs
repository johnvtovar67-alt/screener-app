import fs from 'node:fs';
import path from 'node:path';
import * as espree from 'espree';
import {createRequire,isBuiltin} from 'node:module';
const cache=new Map();
function resolve(from,spec) {
  const base=spec.startsWith('.')?path.resolve(path.dirname(from),spec):spec.startsWith('@/')?path.resolve(spec.slice(2)):null;
  if(!base)return null;
  return [base,...['.js','.jsx','.mjs','.cjs','.json','/index.js','/index.jsx'].map(x=>base+x)].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
}
function exportsOf(file){
  if(cache.has(file))return cache.get(file);
  const names=new Set();cache.set(file,names);
  if(!/\.[cm]?jsx?$/.test(file))return names;
  const ast=espree.parse(fs.readFileSync(file,'utf8'),{ecmaVersion:'latest',sourceType:'module',ecmaFeatures:{jsx:true}});
  for(const n of ast.body){
    if(n.type==='ExportDefaultDeclaration')names.add('default');
    if(n.type==='ExportNamedDeclaration'){
      for(const s of n.specifiers)names.add(s.exported.name);
      const d=n.declaration;if(d?.id)names.add(d.id.name);
      for(const v of d?.declarations||[])if(v.id.type==='Identifier')names.add(v.id.name);else if(v.id.properties)for(const p of v.id.properties)if(p.value?.name)names.add(p.value.name);
    }
    if(n.type==='ExportAllDeclaration'){const target=resolve(file,n.source.value);if(target)for(const name of exportsOf(target))if(name!=='default')names.add(name);}
  }
  return names;
}
export default {rules:{'jsx-bindings':{meta:{type:'problem',schema:[]},create(ctx){
 return {JSXOpeningElement(n){
  let name=n.name;while(name.type==='JSXMemberExpression')name=name.object;
  if(name.type!=='JSXIdentifier'||! /^[A-Z]/.test(name.name))return;
  let scope=ctx.sourceCode.getScope(n);
  while(scope){if(scope.set.has(name.name))return;scope=scope.upper;}
  ctx.report({node:name,message:'Undefined JSX binding '+name.name});
 }};
}},'valid-imports':{meta:{type:'problem',schema:[]},create(ctx){
  function check(n){const spec=n.source?.value;if(typeof spec!=='string')return;
    if(!spec.startsWith('.')&&!spec.startsWith('@/')){
      try{if(!isBuiltin(spec))createRequire(ctx.filename).resolve(spec);}catch{ctx.report({node:n,message:'Unresolved dependency '+spec});}
      return;
    }
    const file=resolve(ctx.filename,spec);
    if(!file){ctx.report({node:n,message:'Unresolved local module '+spec});return;}
    if(!/\.[cm]?jsx?$/.test(file)||file.endsWith('.cjs'))return;
    const names=exportsOf(file);
    for(const s of n.specifiers||[]){
      const name=s.type==='ImportDefaultSpecifier'?'default':s.type==='ImportSpecifier'?s.imported.name:s.type==='ExportSpecifier'?s.local.name:null;
      if(name&&!names.has(name))ctx.report({node:s,message:'Missing export '+name+' from '+spec});
    }
  }
  return {ImportDeclaration:check,ExportNamedDeclaration:check,ExportAllDeclaration:check,ImportExpression:check};
}}}};
