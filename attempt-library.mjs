import {ATTEMPT_LIMITS,captureAttempt,normalizeAttempt,boundAttempts,readAttemptRecords,summarizeAttempt,exposeAttempt} from './attempt-library-model.mjs';
export {ATTEMPT_LIMITS,captureAttempt} from './attempt-library-model.mjs';

export const ATTEMPT_DB_NAME='websurf-attempts-v1';
export const ATTEMPT_STORE_NAME='attempts';
const sessionWarning='Attempt storage is unavailable; recordings last for this page session only.';
const defaultFactory=()=>{try{return globalThis.indexedDB||null;}catch{return null;}};

function connect(factory,name,timeoutMs){
  return new Promise(resolve=>{
    if(!factory)return resolve({db:null,warning:sessionWarning});
    let request,done=false;
    const finish=(db,warning='')=>{if(done){db?.close();return;}done=true;clearTimeout(timer);resolve({db,warning});};
    const timer=setTimeout(()=>finish(null,'Attempt storage did not respond; recordings last for this page session only.'),timeoutMs);
    try{request=factory.open(name,1);}catch{return finish(null,sessionWarning);}
    request.onupgradeneeded=()=>{try{if(!request.result.objectStoreNames.contains(ATTEMPT_STORE_NAME))request.result.createObjectStore(ATTEMPT_STORE_NAME,{keyPath:'id'});}catch{request.transaction?.abort();}};
    request.onerror=()=>finish(null,sessionWarning);
    request.onblocked=()=>finish(null,'Another tab is blocking attempt storage; recordings last for this page session only.');
    request.onsuccess=()=>finish(request.result);
  });
}

/** Mutations read fresh data and replace this small, dedicated store atomically.
 * No awaits occur inside an active IndexedDB transaction. */
function transaction(db,mutator){
  return new Promise((resolve,reject)=>{
    let tx,request,result,failure,timer;
    const fail=error=>{failure ||= error||Error('Attempt storage transaction failed.');};
    try{
      tx=db.transaction(ATTEMPT_STORE_NAME,mutator?'readwrite':'readonly');const store=tx.objectStore(ATTEMPT_STORE_NAME);
      timer=setTimeout(()=>{fail(Error('Attempt storage transaction timed out.'));try{tx.abort();}catch{reject(failure);}},5000);
      tx.oncomplete=()=>{clearTimeout(timer);resolve(result);};
      tx.onabort=()=>{clearTimeout(timer);reject(failure||tx.error||Error('Attempt storage transaction was aborted.'));};
      tx.onerror=event=>fail(event.target?.error||tx.error);
      request=store.getAll(undefined,ATTEMPT_LIMITS.entries+1);
      request.onsuccess=()=>{
        try{
          const loaded=readAttemptRecords(request.result);
          result=mutator?{...boundAttempts(mutator(loaded.records)),warning:loaded.warning}:loaded;
          if(result.droppedRecordings)result.warning ||= 'Older attempt recordings reached the library budget; their summaries remain.';
          if(mutator){store.clear();for(const record of result.records)store.put(record);}
        }catch(error){fail(error);tx.abort();}
      };
    }catch(error){clearTimeout(timer);reject(error);}
  });
}

/** Native IndexedDB with a bounded in-memory fallback; never touches PB storage. */
export async function openAttemptLibrary({indexedDB=defaultFactory(),name=ATTEMPT_DB_NAME,openTimeoutMs=2000}={}){
  if(typeof name!=='string'||!name||name.length>120)throw Error('Invalid attempt database name.');
  const timeout=Math.max(100,Math.min(5000,Number(openTimeoutMs)||2000));
  let db=null,mode='suspended',warning='',records=[],queued=Promise.resolve();
  const enqueue=action=>{const next=queued.then(action);queued=next.catch(()=>{});return next;};
  const adopt=result=>{records=result.records;if(result.warning)warning=result.warning;};
  const fallBack=message=>{db?.close();db=null;mode='memory';warning=message||sessionWarning;};
  function attach(connection){
    db=connection;mode='indexeddb';warning='';
    connection.onversionchange=()=>{connection.close();if(db===connection){db=null;mode='suspended';warning='Attempt storage changed in another tab; the next action will reopen it.';}};
  }
  async function ensure(){
    if(mode!=='suspended')return;
    const opened=await connect(indexedDB,name,timeout);
    if(opened.db)attach(opened.db);else{db=null;warning=opened.warning;mode='memory';}
  }
  async function refresh(){
    await ensure();if(!db)return;
    try{const result=await transaction(db);warning='';adopt(result);}catch{fallBack(sessionWarning);}
  }
  const memoryMutation=mutator=>{const result=boundAttempts(mutator(records));adopt(result);return result;};
  async function mutate(mutator,id){
    await ensure();let result;
    if(!db)result=memoryMutation(mutator);
    else{
      try{result=await transaction(db,mutator);warning='';adopt(result);}
      catch(error){
        if(error?.name==='QuotaExceededError'){
          try{
            result=await transaction(db,current=>mutator(current).map(record=>({...record,bundleJSON:null,recordingBytes:0})));
            adopt(result);warning='Attempt storage is full; summaries were saved without recordings.';
          }catch{fallBack('Attempt storage is blocked or full; recordings last for this page session only.');result=memoryMutation(mutator);}
        }else{fallBack(sessionWarning);result=memoryMutation(mutator);}
      }
    }
    const retained=id?records.find(record=>record.id===id):null;
    return {ok:true,id:id||null,durable:mode==='indexeddb',recordingStored:Boolean(retained?.bundleJSON),warning,
      droppedRecordings:result?.droppedRecordings||0,droppedSummaries:result?.droppedSummaries||0};
  }
  // Explicit retry at a navigation boundary, not a silent replacement of
  // the memory-fallback contract. Preserve all retained session rows and merge
  // with fresh durable rows in one transaction; never overwrite from a stale snapshot.
  async function recoverDurable(id){
    if(db){await refresh();if(db)return retainedOutcome(id);}
    const opened=await connect(indexedDB,name,timeout);
    if(!opened.db){warning=opened.warning||sessionWarning;return retainedOutcome(id);}
    const session=records.slice();
    try{
      const result=await transaction(opened.db,current=>[...session,...current]);
      attach(opened.db);adopt(result);
      return retainedOutcome(id);
    }catch(error){
      opened.db.close();db=null;mode='memory';records=session;
      warning='Attempt storage retry failed; recordings last for this page session only: '+(error?.message||'unknown failure');
      return retainedOutcome(id);
    }
  }
  function retainedOutcome(id){
    const retained=id?records.find(record=>record.id===id):null;
    return {ok:!id||Boolean(retained),id:id||null,durable:mode==='indexeddb',recordingStored:Boolean(retained?.bundleJSON),warning};
  }
  await refresh();
  const api={
    put(captured){
      let incoming;try{incoming=normalizeAttempt(structuredClone(captured),{salvage:false}).record;}catch(error){return Promise.resolve({ok:false,id:null,durable:false,recordingStored:false,warning:'Attempt could not be saved: '+error.message});}
      return enqueue(()=>mutate(current=>[incoming,...current],incoming.id));
    },
    recoverDurable(id){return enqueue(()=>recoverDurable(id));},
    list(){return enqueue(async()=>{await refresh();return records.map(summarizeAttempt);});},
    get(id){return enqueue(async()=>{await refresh();return exposeAttempt(records.find(record=>record.id===id));});},
    remove(id){return enqueue(()=>mutate(current=>current.filter(record=>record.id!==id)));},
    clear(){return enqueue(()=>mutate(()=>[]));},
    close(){if(db){db.close();db=null;mode='suspended';}},
    reopen(){return enqueue(async()=>{await refresh();return api;});},
    get status(){return {mode,durable:mode==='indexeddb',warning,entries:records.length,recordingBytes:records.reduce((sum,record)=>sum+record.recordingBytes,0),limits:{...ATTEMPT_LIMITS}};},
  };
  return api;
}
