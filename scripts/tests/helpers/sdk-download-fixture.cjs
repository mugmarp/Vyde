const path=require('node:path');
const {createLoader}=require('./load-typescript.cjs');

// Installed legacy SDK JS + production manager. Only native boundaries are fake.
function sdkDownloadFixture(results=[{status:200,size:20}]){
 const files=new Map(),subscriptions=new Set(),completed=[],errors=[],cancellations=[];
 let sequence=0,attempt=0;
 const native={
  documentDirectory:'file:///',cacheDirectory:'file:///cache/',
  addListener:()=>{const sub={remove:()=>subscriptions.delete(sub)};subscriptions.add(sub);return sub;},
  getInfoAsync:async uri=>uri.endsWith('/')?{exists:true,isDirectory:true}:files.has(uri)?{exists:true,isDirectory:false,size:files.get(uri)}:{exists:false},
  makeDirectoryAsync:async()=>{},deleteAsync:async uri=>{files.delete(uri);},
  moveAsync:async({from,to})=>{files.set(to,files.get(from));files.delete(from);},
  networkTaskCancelAsync:async uuid=>{cancellations.push(uuid);},
  downloadResumableStartAsync:async(_url,file)=>{
   const result=results[attempt++%results.length];
   if(result.error)throw result.error;
   files.set(file,result.size);return {uri:file,status:result.status,headers:result.headers??{'Content-Type':'video/mp4'}};
  },
 };
 const sdk=createLoader({'expo-modules-core':{uuid:{v4:()=>String(++sequence)},UnavailabilityError:Error},'react-native':{Platform:{OS:'android'}},'./ExponentFileSystem':native})(path.resolve(__dirname,'../../../artifacts/vyde/node_modules/expo-file-system/src/legacy/FileSystem.ts'));
 const manager=createLoader({'expo-file-system/legacy':sdk,'../media/audioProcessor':{}})('services/download/downloadManager.ts');
 const start=(extra={})=>manager.start({videoId:'fixture',fileName:'fixture.mp4',uri:'https://example.com/media',onComplete:uri=>completed.push(uri),onError:message=>errors.push(message),...extra});
 return {manager,native,start,files,subscriptions,completed,errors,cancellations};
}
module.exports={sdkDownloadFixture};
