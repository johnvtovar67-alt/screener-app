function nativeQuoteValid(row,date){
 if(!row||row.nativeQualified!==true||row.tradeObserved!==true)return false;
 if(typeof row.volume!=='number'||!Number.isFinite(row.volume)||!(row.volume>0))return false;
 for(const field of ['open','high','low','close'])if(typeof row[field]!=='number'||!Number.isFinite(row[field])||!(row[field]>0))return false;
 if(row.low>Math.min(row.open,row.close)+1e-8||row.high<Math.max(row.open,row.close)-1e-8||row.low>row.high)return false;
 for(const field of ['date','asOf'])if(Object.hasOwn(row,field)&&(typeof row[field]!=='string'||row[field].slice(0,10)!==date))return false;
 return true;
}
module.exports={nativeQuoteValid};
