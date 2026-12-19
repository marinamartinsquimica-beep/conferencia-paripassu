"use strict";
(() => {
  if(location.protocol==="file:")return;
  const current=document.querySelector('meta[name="app-version"]')?.content;
  const notice=document.getElementById("avisoAtualizacao"),button=document.getElementById("atualizar");
  const parseVersion=v=>typeof v==="string"&&/^v?\d+\.\d+\.\d+$/.test(v)?v.replace(/^v/,"").split(".").map(Number):null;
  const isNewer=(next,old)=>{const a=parseVersion(next),b=parseVersion(old);if(!a||!b)return false;for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];return false;};
  let latest=null,checking=false,lastCheck=0;
  async function check(){
    if(checking||document.hidden||Date.now()-lastCheck<60000)return;
    lastCheck=Date.now();checking=true;
    try{
      const path=new URL("version.json",document.baseURI);path.searchParams.set("_",String(lastCheck));
      const response=await fetch(path,{cache:"no-store"});if(!response.ok)return;
      const info=await response.json();
      if(isNewer(info.version,current)){latest=info.version;button.dataset.version=latest;notice.hidden=false;}
    }catch{/* A consulta de versão nunca impede o uso da aplicação. */}
    finally{checking=false;}
  }
  window.addEventListener("focus",check);document.addEventListener("visibilitychange",check);setInterval(check,300000);check();
})();

