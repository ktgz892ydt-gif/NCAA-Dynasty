// Load Cloudflare's widget only when the Worker requests a visitor check.
let loading;
function loadWidget(){
  if(!loading){
    loading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      function failed(){
        clearTimeout(timer);
        script.remove();
        loading=undefined;
        reject(Error('Could not load the visitor check. Please try again.'));
      }
      const timer=setTimeout(failed,15000);
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onload=()=>{
        if(!window.turnstile)return failed();
        window.turnstile.ready(()=>{
          clearTimeout(timer);
          resolve(window.turnstile);
        });
      };
      script.onerror=failed;
      document.head.append(script);
    });
  }
  return loading;
}

async function visitorToken(sitekey,action,signal){
  signal.throwIfAborted();
  let widget,id,abort;
  try{
    return await new Promise((resolve,reject)=>{
      abort=()=>reject(signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      loadWidget().then(api=>{
        signal.throwIfAborted();
        widget=api;
        const fail=()=>reject(Error('The visitor check expired or failed. Please try again.'));
        id=widget.render('#ask-verification',{
          sitekey,action,appearance:'interaction-only',size:'flexible',retry:'never',
          callback:resolve,'error-callback':fail,'expired-callback':fail,'timeout-callback':fail
        });
      }).catch(reject);
    });
  }finally{
    signal.removeEventListener('abort',abort);
    if(id!==undefined)widget.remove(id);
  }
}

export async function postChat(url,route,body,signal,onCheck){
  const headers={'Content-Type':'application/json'};
  const send=()=>fetch(url,{
    method:'POST',credentials:'omit',redirect:'error',headers,body,
    signal:AbortSignal.any([signal,AbortSignal.timeout(40000)])
  });
  let response=await send();
  let data=await response.json();
  // Only the pre-verification response is retried. It cannot spend a model call.
  if(response.status===403 && data.code==='verify' && typeof data.sitekey==='string'){
    onCheck(true);
    headers['X-Dynasty-Verification']=await visitorToken(data.sitekey,route,signal);
    onCheck(false);
    response=await send();
    data=await response.json();
  }
  if(!response.ok)throw Error(data.error||'The chat service is unavailable.');
  return data;
}
