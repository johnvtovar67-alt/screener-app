// Test-only transport annotation at the one real holding quote callsite.
// Actual helper, App wrapper, HTTP handler, timeout and result stay unchanged.
module.exports=function quoteRoleTransport(source){
 if(!this.resourcePath.replace(/\\/g,'/').endsWith('/pages/index.js'))return source;
 const before='requestC1StopQuote(symbol),holdingPriceOnly:true';
 if(source.split(before).length!==2)throw new Error('One exact current holding quote callsite required');
 return source.replace(before,"requestC1StopQuote(symbol,{fetcher:(url,init)=>fetch(url,{...init,headers:{...init.headers,'X-Fixture-Quote-Purpose':'holding-display'}})}),holdingPriceOnly:true");
};
