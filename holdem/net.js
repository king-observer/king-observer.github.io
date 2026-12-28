// 공개 MQTT 중계 서버 여러 곳에 같은 상태를 보관한다. 내용은 테이블 코드에서 만든 키로 암호화한다.
(function(){
const HOSTS=['wss://mqtt.eclipseprojects.io:443/mqtt','wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt'];
const AL='23456789ABCDEFGHJKMNPQRSTUVWXYZ',enc=new TextEncoder(),dec=new TextDecoder();
const code=()=>{let s='';while(s.length<10){const b=crypto.getRandomValues(new Uint8Array(1))[0];if(b<248)s+=AL[b%31]}return s};
const clean=v=>{const m=String(v||'').toUpperCase().split('#').pop().replace(/[^0-9A-Z]/g,'');return m.length===10?m:''};
const newer=(a,b)=>a.seq!==b.seq?a.seq>b.seq:a.wid<b.wid;
const sha=async t=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(t)));
const ok=n=>n&&Array.isArray(n.players)&&Array.isArray(n.hist)&&Number.isInteger(n.seq)&&typeof n.wid==='string';
async function open(c,h){
  const topic='holdem-v1/'+[...(await sha('topic:'+c))].slice(0,16).map(x=>x.toString(16).padStart(2,'0')).join('');
  const k=await crypto.subtle.importKey('raw',await sha('key:'+c),'AES-GCM',false,['encrypt','decrypt']);
  const pack=async s=>{const iv=crypto.getRandomValues(new Uint8Array(12)),d=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(JSON.stringify(s))));let o='';for(const x of [...iv,...d])o+=String.fromCharCode(x);return btoa(o)};
  const unpack=async p=>{const b=Uint8Array.from(atob(typeof p==='string'?p:dec.decode(p)),x=>x.charCodeAt(0));return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},k,b.slice(12))))};
  let dead=false;
  const L=HOSTS.map(u=>{
    const l={up:false,seen:null,t:0};
    l.c=mqtt.connect(u,{clientId:'hd_'+Math.random().toString(36).slice(2,14),clean:true,keepalive:25,reconnectPeriod:1500,connectTimeout:8000});
    l.c.on('connect',()=>l.c.subscribe(topic,{qos:1},e=>{if(e||dead)return;l.up=true;tell();sync(l,1500)}));
    l.c.on('close',()=>{l.up=false;l.seen=null;tell()});l.c.on('error',()=>{});
    l.c.on('message',async(_,p)=>{let n;try{n=await unpack(p)}catch{return}if(dead||!ok(n))return;l.seen=n;h.state(n);sync(l,300+Math.random()*900)});
    return l});
  const tell=()=>{if(!dead)h.up(L.some(l=>l.up))};
  // 이 서버에 보관된 상태가 내 것보다 오래됐으면 다시 올린다
  const sync=(l,ms)=>{clearTimeout(l.t);l.t=setTimeout(()=>{const m=h.mine();if(!dead&&l.up&&m&&(!l.seen||newer(m,l.seen)))push(l,m)},ms)};
  const push=async(l,s)=>{const d=await pack(s);return new Promise(r=>{if(!l.up)return r(false);const t=setTimeout(()=>r(false),5000);l.c.publish(topic,d,{qos:1,retain:true},e=>{clearTimeout(t);r(!e)})})};
  const wake=()=>{if(!document.hidden)L.forEach(l=>{if(!l.c.connected)try{l.c.reconnect()}catch{}})};
  document.addEventListener('visibilitychange',wake);
  return{put:s=>new Promise(r=>{let n=0;L.forEach(l=>push(l,s).then(v=>{if(v)r(true);else{sync(l,1500);if(++n===L.length)r(false)}}))}),
    close(){dead=true;document.removeEventListener('visibilitychange',wake);L.forEach(l=>{clearTimeout(l.t);l.c.end(true)})}};
}
window.Net={open,code,clean,newer};
})();
