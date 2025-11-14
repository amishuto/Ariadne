const P=/(衝撃|驚愕|ヤバい|最強|地獄|天才|必見|!!)/;function q(){var l,f,g,x,h;const e=location.href,n=location.hostname.replace(/^www\./,""),t=document.title||"Untitled",o=(f=(l=document.querySelector("h1"))==null?void 0:l.textContent)==null?void 0:f.trim(),r=(((g=document.body)==null?void 0:g.innerText)||"").replace(/\s+/g," ").slice(0,8e3),c=((x=document.querySelector("time"))==null?void 0:x.getAttribute("datetime"))||((h=document.querySelector('[itemprop="datePublished"]'))==null?void 0:h.getAttribute("content"))||void 0,s=U(),i=/(出典|参考|doi|http)/i.test(r),u=/\d+%|\d{4}/.test(r),p={clickbait:P.test(t),infiniteScroll:!!document.querySelector("[data-infinite-scroll], .infinite-scroll"),popup:!!document.querySelector('[class*="popup"], [class*="modal"]')},v=I(o,r);return{url:e,domain:n,title:t,h1:o,text:r,date:c,linkDensity:s,hasCitation:i,hasNumbers:u,ui:p,tags:v}}function U(){var t;const e=document.querySelectorAll("a").length,n=(((t=document.body)==null?void 0:t.innerText)||"").split(/\s+/).length;return n?Math.min(1,e/n):0}function I(e,n){var s;const t=(s=document.querySelector('meta[name="keywords"], meta[name="news_keywords"]'))==null?void 0:s.getAttribute("content"),o=t?t.split(",").map(i=>i.trim()):[],r=(e||"").split(/\s|、|,|・/).filter(i=>i.length>2),c=(n||"").split(/[^\p{L}\p{N}]+/u).filter(i=>i.length>3).slice(0,5);return Array.from(new Set([...o,...r,...c])).slice(0,6)}function $(e){return new Promise((n,t)=>{chrome.runtime.sendMessage(e,o=>{const r=chrome.runtime.lastError;if(r){t(r);return}n(o)})})}const O={load_scale:["#2C7FB8","#E6C229","#D95F02"],conf_scale:["#A6A6A6","#7DB7E8","#2C7FB8"],risk_cat:["#3CB371","#F0C419","#D92D20"],att_scale:["#8DA0CB","#66C2A5","#F29A61"],mode_bin:{explore:"#2C7FB8",exploit:"#3CB371",over:"#F29A61"},agency_scale:["#A6A6A6","#3CB371","#F29A61"],div_scale:["#3CB371","#F0C419","#D92D20"],fg:"#E6E7EA",bg:"#1F2328"},j={load_scale:["#2C7FB8","#F2C744","#D95F02"],conf_scale:["#9E9E9E","#8DA0CB","#4E79A7"],risk_cat:["#4E79A7","#F28E2B","#E15759"],att_scale:["#B39DDB","#80CBC4","#F28E2B"],mode_bin:{explore:"#4E79A7",exploit:"#80CBC4",over:"#F28E2B"},agency_scale:["#9E9E9E","#80CBC4","#F28E2B"],div_scale:["#80CBC4","#F2C744","#E15759"],fg:"#FFFFFF",bg:"#1F2328"};function T(e){return Math.max(0,Math.min(1,e))}function A(e,n,t){const o=parseInt(e.slice(1),16),r=parseInt(n.slice(1),16),c=o>>16&255,s=o>>8&255,i=o&255,u=r>>16&255,p=r>>8&255,v=r&255,l=Math.round(c+(u-c)*t),f=Math.round(s+(p-s)*t),g=Math.round(i+(v-i)*t);return"#"+((1<<24)+(l<<16)+(f<<8)+g).toString(16).slice(1)}function E(e,n){const t=T(n);return t<=.5?A(e[0],e[1],t*2):A(e[1],e[2],(t-.5)*2)}function D(e,n){return n<.34?{hex:e[0],label:"safe"}:n<.67?{hex:e[1],label:"warn"}:{hex:e[2],label:"risk"}}const w={};function R(e,n){const t=w[e];return!t||t.label===n.label?(w[e]=n,n):t.label==="safe"&&n.label==="risk"||t.label==="risk"&&n.label==="safe"?t:(w[e]=n,n)}function z(e){const n=e.scheme==="cvd_safe"?j:O,t=T(e.value);switch(e.axis){case"cognitive_load":{const o=E(n.load_scale,t),r=t<.33?"safe":t<.66?"warn":"risk";return{hex:o,fg:n.fg,bg:n.bg,label:r}}case"confidence":{const o=E(n.conf_scale,t),r=t<.33?"info":t<.66?"neutral":"safe";return{hex:o,fg:n.fg,bg:n.bg,label:r}}case"risk":{const o=R("risk",D(n.risk_cat,t));return{hex:o.hex,fg:n.fg,bg:n.bg,label:o.label}}case"attention":{const o=(e.secondary??0)>.75,r=o?n.att_scale[2]:E(n.att_scale,t),c=o||t<.33?"warn":t<.66?"safe":"warn";return{hex:r,fg:n.fg,bg:n.bg,label:c}}case"mode":{const o=t<.4?n.mode_bin.explore:t<.8?n.mode_bin.exploit:n.mode_bin.over,r=t<.4?"info":t<.8?"safe":"warn";return{hex:o,fg:n.fg,bg:n.bg,label:r}}case"agency":{const o=t<.4?n.agency_scale[0]:t<.8?n.agency_scale[1]:n.agency_scale[2],r=t<.4?"neutral":t<.8?"safe":"warn";return{hex:o,fg:n.fg,bg:n.bg,label:r}}case"diversity":{const{hex:o,label:r}=D(n.div_scale,1-t);return{hex:o,fg:n.fg,bg:n.bg,label:r}}default:return{hex:n.bg,fg:n.fg,bg:n.bg,label:"neutral"}}}let F=null,d=null,k=null,m=!1;function N(e){k=e.onSnooze;const n=document.createElement("div");n.id="cc-hud-container",n.style.position="fixed",n.style.right="16px",n.style.bottom="16px",n.style.zIndex="2147483647",document.documentElement.appendChild(n),F=n.attachShadow({mode:"open"}),d=document.createElement("div"),d.id="wrap";const t=document.createElement("style");t.textContent=fe,F.append(t,d)}function H(e){var t;if(!d)return;const n=ae();if(e!=null&&e.snoozedUntil&&e.snoozedUntil>Date.now()){m=!1,d.innerHTML='<div class="dot snoozed" aria-label="Context Compass"></div>',(t=d.querySelector(".dot"))==null||t.addEventListener("click",()=>{m=!m,M(e)});return}M(e,n)}function M(e,n){var p,v,l,f,g,x,h;if(!d)return;const t=e.position??se(),o=ce(t,e.history,e.prefs.mentalEnergy),r=((p=e.cards.purpose[0])==null?void 0:p.breakdown)??{},c=e.cards.purpose[1],s=de(e,n);d.innerHTML=`
    <div class="dot" aria-label="Context Compass" style="background:${s.hex}; box-shadow:0 3px 10px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.12);"></div>
    <div class="panel" ${m?"":"hidden"}>
      <div class="always">
        ${V(t,n)}
        <div class="hint">${o}</div>
        <div class="actions">
          <button id="open-counter" ${e.cards.counter[0]?"":"disabled"}>別視点を開く</button>
          <button id="open-evidence" ${e.cards.evidence[0]?"":"disabled"}>一次情報を確認</button>
        </div>
        <button class="snooze" id="cc-snooze-mini">15分休止</button>
      </div>
      <details class="more">
        <summary>詳細を見る</summary>
        ${W(t,e,n)}
        ${Y(e.evidenceSignals,n)}
        ${G(t,n)}
        ${J(t,e.history,n)}
        ${Z(e.history,n)}
        <div class="cc-chips">${Q(r)}</div>
        ${X(c)}
      </details>
    </div>
  `;const i=d.querySelector(".dot"),u=d.querySelector(".panel");i==null||i.addEventListener("click",()=>{m=!m,u==null||u.toggleAttribute("hidden",!m)}),(v=d.querySelector("#open-counter"))==null||v.addEventListener("click",()=>{var a;return y((a=e.cards.counter[0])==null?void 0:a.url)}),(l=d.querySelector("#open-evidence"))==null||l.addEventListener("click",()=>{var a;return y((a=e.cards.evidence[0])==null?void 0:a.url)}),(f=d.querySelector("#cc-snooze-mini"))==null||f.addEventListener("click",()=>k==null?void 0:k()),(g=d.querySelector(".seg.d"))==null||g.addEventListener("click",()=>{var a;return y((a=e.cards.counter[0])==null?void 0:a.url)}),(x=d.querySelector(".seg.e"))==null||x.addEventListener("click",()=>{var a;return y((a=e.cards.evidence[0])==null?void 0:a.url)}),(h=d.querySelector(".seg.m"))==null||h.addEventListener("click",()=>{var a;return y(e.lowEmotionUrl??((a=e.cards.purpose[0])==null?void 0:a.url))})}function V(e,n){const t={diversity:.33,evidence:.34,emotion:.33},o=b("diversity",e.diversity??t.diversity,n),r=b("confidence",e.evidence??t.evidence,n),c=b("attention",e.emotion??t.emotion,n);return`
    <div class="cc-ribbon" title="D / E / Em">
      <i class="seg d" style="--weight:${e.diversity??t.diversity};background:${o}"></i>
      <i class="seg e" style="--weight:${e.evidence??t.evidence};background:${r}"></i>
      <i class="seg m" style="--weight:${e.emotion??t.emotion};background:${c}"></i>
    </div>
  `}function W(e,n,t){const o=ne(e.topic),r=(e.recency??0)*60+20,c=te(e.stance),s=2+(e.evidence??0)*4,i=.2+(e.emotion??0)*.5,u=n.prefs.mode==="explore"?0:n.prefs.mode==="compare"?.5:1,p=b("mode",u,t),v=b("risk",1-(e.diversity??.5),t),l={x:80,y:80},f=B(l,o+c.angleOffset,r*c.length);return`
    <div class="cc-compass">
      <svg viewBox="0 0 160 160" role="img" aria-label="コンパス">
        <circle cx="${l.x}" cy="${l.y}" r="60" fill="none" stroke="#2c2c2c" stroke-dasharray="4 4" />
        <circle cx="${l.x}" cy="${l.y}" r="${r}" fill="none" stroke="${v}" stroke-opacity="${i}" />
        ${["北","東","南","西"].map((g,x)=>{const h=x*90,a=B(l,h,60);return`<text x="${a.x}" y="${a.y}" font-size="10" fill="#6c6c6c">${g}</text>`}).join("")}
        <line x1="${l.x}" y1="${l.y}" x2="${f.x}" y2="${f.y}" stroke="${p}" stroke-width="${s}" marker-end="url(#arrowhead)" />
        <defs>
          <marker id="arrowhead" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <polygon points="0 0, 6 3, 0 6" fill="${p}" />
          </marker>
        </defs>
      </svg>
    </div>
  `}function Y(e,n){return`
    <div class="cc-bullet">
      <label>Evidence 内訳 (引用 / 数値 / リンク密度)</label>
      <div class="track">${[{value:e.citation,axis:"confidence"},{value:e.numbers,axis:"cognitive_load"},{value:e.links,axis:"attention"}].map(o=>`<i style="width:${le(o.value)};background:${b(o.axis,o.value,n)}"></i>`).join("")}</div>
    </div>
  `}function G(e,n){const{x:t,y:o}=oe(e.diversity??0,e.evidence??0,e.emotion??0),r=b("diversity",e.diversity??.5,n);return`
    <div class="cc-ternary">
      <svg viewBox="0 0 120 110">
        <polygon points="60,5 5,105 115,105" fill="none" stroke="#2f2f2f" />
        <circle cx="${t}" cy="${o}" r="4" fill="${r}" />
      </svg>
    </div>
  `}function J(e,n,t){const o={diversity:e.diversity??0,evidence:e.evidence??0,emotion:e.emotion??0},r={diversity:n.diversity[n.diversity.length-2]??o.diversity,evidence:n.evidence[n.evidence.length-2]??o.evidence,emotion:n.emotion[n.emotion.length-2]??o.emotion};return`<div class="diff-row">${[{label:"diversity",axis:"diversity",current:o.diversity,previous:r.diversity},{label:"evidence",axis:"confidence",current:o.evidence,previous:r.evidence},{label:"emotion",axis:"attention",current:o.emotion,previous:r.emotion}].map(({label:s,axis:i,current:u,previous:p})=>K(s,i,u,p,t)).join("")}</div>`}function K(e,n,t,o,r){const c=t-o,s=c>=0?"▲":"▼",i=b(n,Math.abs(c),r);return`<span class="diff-pill" style="border-color:${i};color:${i}">${e}: ${s}${Math.abs(c).toFixed(2)}</span>`}function Q(e){return Object.entries(e).sort((t,o)=>Math.abs(o[1])-Math.abs(t[1])).slice(0,3).map(([t,o])=>`<span class="cc-chip">${t}: ${o.toFixed(2)}</span>`).join("")||'<span class="cc-chip">理由データなし</span>'}function X(e){if(!e)return'<p class="cc-why-not">Why not?: 候補なし</p>';const[n]=Object.entries(e.breakdown).sort((o,r)=>o[1]-r[1]);return`<p class="cc-why-not">Why not?: ${n?`${n[0]}が相対的に低い`:"多様性維持のため"}</p>`}function Z(e,n){return`
    <div class="cc-sparklines">
      ${[{label:"Diversity",data:e.diversity,axis:"diversity"},{label:"Evidence",data:e.evidence,axis:"confidence"},{label:"Emotion",data:e.emotion,axis:"attention"}].map(o=>{const r=re(o.data),c=b(o.axis,o.data.at(-1)??.5,n);return`<figure>${o.label}<svg viewBox="0 0 60 20"><polyline points="${r}" fill="none" stroke="${c}" stroke-width="1.4" /></svg></figure>`}).join("")}
    </div>
  `}function y(e){e&&$({type:"OPEN_URL",payload:{url:e}}).catch(()=>{})}const ee={政策:0,テック:90,科学:180,経済:270};function ne(e){return ee[e??""]??45}function te(e){switch(e){case"pro":return{angleOffset:0,length:1};case"con":return{angleOffset:180,length:.8};default:return{angleOffset:90,length:.5}}}function B(e,n,t){const o=(n-90)*Math.PI/180;return{x:e.x+t*Math.cos(o),y:e.y+t*Math.sin(o)}}function oe(e,n,t){const o=e+n+t||1,r=e/o,c=n/o,s=t/o,i=60*r+0*c+120*s,u=100-90*r+0*c-90*s;return{x:i,y:u}}function re(e){if(e.length===0)return"";const n=Math.max(...e,1),t=Math.min(...e,0),o=n-t||1;return e.map((r,c)=>{const s=c/Math.max(e.length-1,1)*60,i=20-(r-t)/o*18;return`${s},${i}`}).join(" ")}function ce(e,n,t){const r=[["多様性",e.diversity-C(n.diversity)],["根拠",e.evidence-C(n.evidence)],["情動",e.emotion-C(n.emotion)]].sort((c,s)=>Math.abs(s[1])-Math.abs(c[1]))[0];if(r&&Math.abs(r[1])>.05){const c=r[1]>=0?"+":"";return`${r[0]} ${c}${r[1].toFixed(2)}（過去比）`}return ie(t)}function C(e){return e.length?e.reduce((n,t)=>n+t,0)/e.length:0}function ie(e){switch(e){case"low":return"スローモードで確認中";case"high":return"攻めの視点でキャッチアップ";default:return"バランス重視"}}function se(){return{diversity:0,evidence:0,emotion:0,recency:0,topic:void 0,stance:"neutral"}}function b(e,n,t){return z({axis:e,value:n,scheme:t}).hex}function ae(){return document.documentElement.dataset.theme==="cvd-safe"?"cvd_safe":"default"}function le(e){return`${Math.round((e??0)*100)}%`}function de(e,n){const t=ue(e),o=pe(t,e);return z({axis:t,value:o,scheme:n})}function ue(e){return e.badges.includes("感情スパイク")?"cognitive_load":e.badges.includes("偏り注意")?"diversity":e.badges.includes("根拠が薄い")?"risk":"confidence"}function pe(e,n){const t=n.position;switch(e){case"cognitive_load":return(t==null?void 0:t.emotion)??.9;case"diversity":return(t==null?void 0:t.diversity)??.2;case"risk":return 1-((t==null?void 0:t.evidence)??.4);case"confidence":return(t==null?void 0:t.evidence)??.5;default:return .5}}const fe=`
:host{
  --cc-bg:#16181c;
  --cc-fg:#e6e7ea;
  --cc-muted:#a9acb4;
  --cc-border:#2a2e34;
  --cc-e1:#6b7280;
  --cc-e2:#a1a8b0;
  --cc-e3:#d1d5db;
}
#wrap{font:12px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,'Noto Sans JP',sans-serif;color:var(--cc-fg);}
.dot{width:22px;height:22px;border-radius:999px;background:#1f252b;box-shadow:0 3px 10px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.07);cursor:pointer;}
.dot.snoozed{background:#3a3a3a;}
.panel{position:absolute;right:0;bottom:24px;width:320px;background:var(--cc-bg);color:var(--cc-fg);border:1px solid var(--cc-border);border-radius:12px;padding:12px;box-shadow:0 10px 28px rgba(0,0,0,.45);max-height:60vh;overflow-y:auto;}
.panel[hidden]{display:none;}
.always{display:grid;gap:10px;}
.cc-ribbon{height:10px;border-radius:6px;overflow:hidden;background:#1f2328;outline:1px solid rgba(255,255,255,.04);display:flex;}
.cc-ribbon .seg{flex:var(--weight,0.33);height:100%;cursor:pointer;}
.cc-ribbon .d{background:repeating-linear-gradient(45deg,var(--cc-e1) 0 6px,#4b5563 6px 12px);} 
.cc-ribbon .e{background:var(--cc-e2);} 
.cc-ribbon .m{background:repeating-linear-gradient(135deg,var(--cc-e3) 0 6px,#bfc6ce 6px 12px);} 
.hint{color:var(--cc-muted);} 
.actions{display:flex;gap:8px;} 
.actions button{flex:1 1 auto;padding:6px 8px;border-radius:8px;border:1px solid var(--cc-border);background:#20242a;color:var(--cc-fg);cursor:pointer;} 
.actions button:hover{background:#252a31;} 
.more{margin-top:8px;color:var(--cc-fg);} 
.more summary{cursor:pointer;color:var(--cc-muted);} 
.cc-compass svg{width:100%;height:160px;} 
.cc-bullet{font-size:12px;margin:8px 0;} 
.cc-bullet .track{display:flex;gap:4px;} 
.cc-bullet .track i{height:6px;background:#bdbdbd;flex:1;border-radius:3px;} 
.cc-ternary svg{width:100%;height:120px;} 
.cc-sparklines{display:grid;gap:6px;margin-top:8px;} 
.cc-sparklines figure{margin:0;font-size:11px;color:#bbb;} 
.diff-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;} 
.diff-pill{font-size:11px;border:1px solid #444;padding:2px 6px;border-radius:999px;} 
.cc-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;} 
.cc-chip{font-size:11px;padding:2px 8px;border-radius:999px;background:#1f2028;} 
.cc-why-not{font-size:11px;color:#ffb4d0;margin-top:8px;} 
.snooze{font-size:11px;border:1px dashed var(--cc-border);background:transparent;color:var(--cc-muted);padding:4px 6px;border-radius:6px;cursor:pointer;} 
.snooze:hover{color:var(--cc-fg);} 
`,ge=Date.now();let _=0,L=!1;function be(){var r;const e=window.scrollY,n=window.innerHeight,t=((r=document.body)==null?void 0:r.scrollHeight)??n,o=Math.min(1,(e+n)/Math.max(t,1));_=Math.max(_,Math.round(o*100))}document.addEventListener("scroll",be,{passive:!0});async function S(){if(L)return;L=!0;const n={...q(),metrics:{dwellMs:Date.now()-ge,scrollDepth:_},ts:Date.now()};try{await $({type:"PAGE_CAPTURED",payload:n})}catch(t){console.debug("Context flush failed",t)}}window.addEventListener("pagehide",S);window.addEventListener("beforeunload",S);setTimeout(()=>void S(),2e4);N({onSnooze:()=>$({type:"SNOOZE_HUD"}).catch(()=>{})});$({type:"REQUEST_HUD_STATE"}).then(e=>H(e)).catch(()=>{});chrome.runtime.onMessage.addListener(e=>{(e==null?void 0:e.type)==="HUD_UPDATE"&&H(e.payload)});
//# sourceMappingURL=content.js.map
