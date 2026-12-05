const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoader}=require('./helpers/load-typescript.cjs');
function fixture(){
 const root='file:///private/files/vyde-downloads/',files=new Map(),jobs=[];
 const fs={documentDirectory:'file:///private/files/',getInfoAsync:async uri=>uri===root?{exists:true,isDirectory:true}:files.has(uri)?{exists:true,isDirectory:false,size:files.get(uri)}:{exists:false},readDirectoryAsync:async()=>[...files.keys()].map(uri=>uri.slice(root.length))};
 const worker={enqueueDownload(){},listDownloadJobs:async()=>jobs};
 const manager=createLoader({'expo-file-system/legacy':fs,expo:{requireOptionalNativeModule:()=>worker}})('services/download/downloadManager.ts');
 return {root,files,jobs,fs,manager};
}
test('shared Android root counts native, legacy, transfer and processing files exactly once',async()=>{
 const f=fixture();
 for(const [name,mb] of [['job-1-abcdefghijk.mp4',10],['legacy.m4a',1],['.job-2.part',2],['.job-2.processed.part',3]])f.files.set(f.root+name,mb*1048576);
 assert.equal(await f.manager.totalStorageMB(),16);assert.equal((await f.manager.listDownloads()).length,2);
});
test('logical file helpers resolve a completed native job to its physical output',async()=>{
 const f=fixture();f.jobs.push({id:1,videoId:'abcdefghijk',fileName:'abcdefghijk.mp4',status:'completed',uri:f.root+'job-1-abcdefghijk.mp4',sizeBytes:10485760});
 assert.equal(await f.manager.fileExists('abcdefghijk.mp4'),true);assert.equal(await f.manager.fileSize('abcdefghijk.mp4'),10485760);
});
test('a directory read failure cannot become an empty storage report',async()=>{
 const f=fixture();f.fs.readDirectoryAsync=async()=>{throw new Error('storage unavailable');};
 await assert.rejects(f.manager.totalStorageMB(),/storage unavailable/);
});
test('missing or invalid file sizes cannot become a false zero',async()=>{
 const f=fixture();f.files.set(f.root+'native.mp4',undefined);
 await assert.rejects(f.manager.totalStorageMB(),/size could not be read/);
});
test('file helper I/O failures stay distinct from missing files',async()=>{
 const f=fixture();f.fs.getInfoAsync=async()=>{throw new Error('I/O failure');};
 await assert.rejects(f.manager.fileExists('legacy.mp4'),/I\/O failure/);await assert.rejects(f.manager.fileSize('legacy.mp4'),/I\/O failure/);
});
test('an actually empty directory reports zero storage',async()=>{
 assert.equal(await fixture().manager.totalStorageMB(),0);
});
