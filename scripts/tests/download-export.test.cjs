const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoader,deferred,settle}=require('./helpers/load-typescript.cjs');
function fixture(){
 let current={videoId:'abcdefghijk',fileName:'abcdefghijk.webm',format:'audio',status:'completed',uri:'file:///private/job-1-abcdefghijk.webm',title:'Audio',mimeType:'audio/webm'};
 const shares=[],file={exists:true,size:30,uri:current.uri};
 const sharing={isAvailableAsync:async()=>true,shareAsync:async(...args)=>shares.push(args)};
 const downloads={inspectDownload:async()=>file,localUri:name=>'file:///legacy/'+name};
 const helper=createLoader({'expo-sharing':sharing,'./downloadManager':downloads})('services/download/exportDownload.ts').exportCompletedDownload;
 return {shares,file,sharing,downloads,export:()=>helper(()=>current),get current(){return current;},setCurrent:item=>{current=item;}};
}
test('export uses the verified current native output and actual audio MIME',async()=>{
 const f=fixture();await f.export();assert.equal(f.shares.length,1);assert.equal(f.shares[0][0],f.current.uri);assert.equal(f.shares[0][1].mimeType,'audio/webm');
});
test('deletion while sharing availability is pending cancels export before inspection',async()=>{
 const f=fixture(),gate=deferred();f.sharing.isAvailableAsync=()=>gate.promise;
 const pending=f.export();await settle();f.setCurrent(undefined);gate.resolve(true);
 await assert.rejects(pending,/changed|removed/);assert.equal(f.shares.length,0);
});
test('replacement during file inspection cannot export the old physical file',async()=>{
 const f=fixture(),gate=deferred();f.downloads.inspectDownload=()=>gate.promise;
 const pending=f.export();await settle();f.setCurrent({...f.current,uri:'file:///private/job-2-abcdefghijk.webm'});gate.resolve(f.file);
 await assert.rejects(pending,/changed|removed/);assert.equal(f.shares.length,0);
});
for(const file of [{exists:false},{exists:true,size:0},{exists:true,size:20,uri:'file:///wrong-output.webm'}])test(`invalid offline file cannot be offered for export: ${JSON.stringify(file)}`,async()=>{
 const f=fixture();f.downloads.inspectDownload=async()=>file;await assert.rejects(f.export(),/missing|changed/);assert.equal(f.shares.length,0);
});
test('native share rejection is recoverable and preserves the completion',async()=>{
 const f=fixture(),selected=f.current;f.sharing.shareAsync=async()=>{throw new Error('native receiver failure');};
 await assert.rejects(f.export(),/offline download is retained/);assert.equal(f.current,selected);assert.equal(f.current.status,'completed');
});
test('sharing unavailability and inspection I/O errors have explicit error messages',async()=>{
 const f=fixture();f.sharing.isAvailableAsync=async()=>false;await assert.rejects(f.export(),/Sharing is unavailable/);
 f.sharing.isAvailableAsync=async()=>true;f.downloads.inspectDownload=async()=>{throw new Error('disk failure');};await assert.rejects(f.export(),/could not be verified/);assert.equal(f.shares.length,0);
});
