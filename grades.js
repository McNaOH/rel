/* REL grade calculator · relulfg.com/grades
   Roumieh (ULFG2) rule: overall = 60% of the higher grade + 40% of the lower one (midterm vs final). */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
var KEY="rel_grades_v1",EPS=1e-9;
var state={m:"",a:"",p:"60",courses:[]},slider=null,toastT=0;

function overall(m,f){return 0.6*Math.max(m,f)+0.4*Math.min(m,f)}
/* smallest whole final grade (0..100) giving overall >= t, or null if impossible */
function need(m,t){
  if(overall(m,100)<t-EPS)return null;
  var f=(t-0.6*m)/0.4;               // final stays the lower grade
  if(f>m)f=(t-0.4*m)/0.6;            // final becomes the higher grade
  f=Math.min(100,Math.max(0,Math.ceil(f-EPS)));
  while(f>0&&overall(m,f-1)>=t-EPS)f--;
  while(f<100&&overall(m,f)<t-EPS)f++;
  return f;
}
function fmt(v){var r=Math.round(v*10)/10;return String(r).replace(/\.0$/,"")}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
/* returns {v:number|null, err:string} — accepts "12,5" too */
function parse(raw,lo,hi){
  var s=String(raw==null?"":raw).trim().replace(",",".");
  if(s==="")return{v:null,err:""};
  if(/^-/.test(s))return{v:null,err:"Grades can't be negative."};
  if(!/^\d{1,3}(\.\d{0,2})?$/.test(s))return{v:null,err:"Type a number, like 45."};
  var v=parseFloat(s);
  if(v<lo||v>hi)return{v:null,err:hi===100?"Grades go from "+lo+" to 100.":"Use a number between "+lo+" and "+hi+"."};
  return{v:v,err:""};
}
function load(){try{var d=JSON.parse(localStorage.getItem(KEY)||"null");if(d&&typeof d==="object"){state.m=typeof d.m==="string"?d.m:"";state.a=typeof d.a==="string"?d.a:"";state.p=typeof d.p==="string"&&d.p?d.p:"60";state.courses=Array.isArray(d.courses)?d.courses.filter(function(c){return c&&typeof c.n==="string"&&typeof c.m==="string"}).slice(0,30):[]}}catch(e){}}
function store(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}}
function toast(t){var el=$("toast");el.textContent=t;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){el.hidden=true},2200)}
function passMark(){var p=parse(state.p,1,100);return p.v===null?60:p.v}

function draw(){
  var M=parse(state.m,0,100),A=parse(state.a,0,100),P=parse(state.p,1,100),p=passMark();
  $("mErr").textContent=M.err;$("m").classList.toggle("bad",!!M.err);
  $("aErr").textContent=A.err||(P.err?"Pass mark: "+P.err:"");
  $("a").classList.toggle("bad",!!A.err);$("p").classList.toggle("bad",!!P.err);
  var out=$("out"),cls=$("cls");
  if(M.v===null){
    out.innerHTML=M.err?"":'<div class="card"><p style="margin:0 0 10px;font-weight:700">No midterm yet? Try one:</p><div class="quick">'+[30,40,50,60,70].map(function(x){return'<button class="chip" type="button" data-try="'+x+'">'+x+"</button>"}).join("")+"</div></div>";
    cls.innerHTML=A.v!==null?'<p class="small">Type your midterm above to compare with the class.</p>':"";
    return;
  }
  var m=M.v,n=need(m,p),best=overall(m,100),worst=overall(m,0),h="";
  if(n===null){
    h+='<section class="res no"><p class="k">Needed on the final</p><p class="v">Not reachable</p><p class="s">Even 100 on the final gives '+fmt(best)+".</p><p class=\"m\">You need "+fmt(p)+". Open “Class average &amp; curve” below and ask your prof if grades will be curved.</p></section>";
  }else if(n===0){
    h+='<section class="res good"><p class="k">Needed on the final</p><p class="v">0</p><p class="s">You already passed. 🎉</p><p class="m">Any final grade gets you at least '+fmt(worst)+". Aim high anyway.</p></section>";
  }else{
    var c=n<=50?"good":n>=75?"hard":"",msg=n<=50?"Very doable. Stay steady.":n>=90?"Very tough, but possible. Go all in.":n>=75?"Hard, but you can do it. Start now.":"Doable. Keep studying.";
    h+='<section class="res '+c+'"><p class="k">You need on the final</p><p class="v">'+n+'</p><p class="s">to pass with '+fmt(p)+".</p><p class=\"m\">"+msg+"</p></section>";
  }
  h+='<div class="pills"><div class="pill"><p class="k">Best case</p><p class="v">'+fmt(best)+'</p><p class="s">with 100 on the final</p></div><div class="pill"><p class="k">Worst case</p><p class="v">'+fmt(worst)+'</p><p class="s">with 0 on the final</p></div></div>';
  var tg=[p].concat([70,80,90,100].filter(function(t){return t>p})).slice(0,4);
  h+='<section class="card"><h2>Aiming higher?</h2><div class="tg">'+tg.map(function(t){var x=need(m,t);return'<div><div class="t">'+(t===p?"Pass ("+fmt(t)+")":fmt(t))+"</div>"+(x===null?'<div class="n x" title="Not reachable">✗</div>':'<div class="n">'+x+"</div>")+"</div>"}).join("")+'</div><p class="small">Grade needed on the final for each overall result. ✗ means not reachable.</p></section>';
  var sv=slider===null?(n===null?100:Math.max(n,0)):slider;
  h+='<section class="card"><h2>Try a final grade</h2><label for="f" class="slv"><span>Final exam: <b id="fv">'+sv+'</b></span><span id="fr"></span></label><input id="f" type="range" min="0" max="100" step="1" value="'+sv+'" aria-label="Final exam grade"><p class="small" id="fx"></p></section>';
  out.innerHTML=h;drawSlider();
  /* class average */
  var ch="";
  if(A.v!==null){
    var a=A.v,d=m-a,shift=Math.max(0,p-a),mc=Math.min(100,m+shift),nc=need(mc,p);
    ch+='<div class="cls"><p>Your midterm is <b>'+fmt(Math.abs(d))+(Math.abs(d)===1?" point ":" points ")+(d>=0?"above":"below")+"</b> the class average ("+fmt(a)+").</p>";
    if(a<40)ch+="<p><b>Hard exam.</b> When the average is this low, some profs curve the grades.</p>";
    if(shift>0)ch+="<p>If the prof added "+fmt(shift)+" points to everyone so the average becomes "+fmt(p)+", your midterm would be <b>"+fmt(mc)+"</b> and you'd need <b>"+(nc===null?"more than 100":nc)+"</b> on the final"+(n===null?".":" instead of "+n+".")+'</p><p class="small">Only an estimate. A curve is up to your prof and is never guaranteed.</p>';
    else ch+='<p class="small">The average is already at or above the pass mark, so a curve is unlikely.</p>';
    ch+="</div>";
  }else ch='<p class="small">Add the class average to see where you stand and what a curve could change.</p>';
  cls.innerHTML=ch;
}
function drawSlider(){
  var r=$("f");if(!r)return;var M=parse(state.m,0,100);if(M.v===null)return;
  var m=M.v,f=+r.value,o=overall(m,f),p=passMark(),ok=o>=p-EPS;
  $("fv").textContent=f;
  $("fr").innerHTML="Overall <b>"+fmt(o)+'</b> <span class="badge'+(ok?"":" no")+'">'+(ok?"Pass":"Fail")+"</span>";
  $("fx").textContent=f>=m?"Your final is the higher grade, so it counts 60%.":"Your midterm is the higher grade, so it counts 60%.";
}
function drawList(){
  var ul=$("list"),p=passMark();
  $("cnt").textContent=state.courses.length?"("+state.courses.length+")":"";
  ul.innerHTML=state.courses.map(function(c,i){var M=parse(c.m,0,100),cp=parse(c.p||"60",1,100).v||60,n=M.v===null?null:need(M.v,cp);
    return'<li><button class="ld" type="button" data-load="'+i+'"><span class="nm">'+esc(c.n)+'</span><span class="dt">Midterm '+esc(c.m)+(cp!==60?" · pass "+fmt(cp):"")+'</span></button><span class="nd" title="Needed on the final">'+(M.v===null?"–":n===null?"✗":n)+'</span><button class="del" type="button" data-del="'+i+'" aria-label="Delete '+esc(c.n)+'">×</button></li>'}).join("");
  $("saveHint").hidden=state.courses.length>0;
}
function sync(){state.m=$("m").value;state.a=$("a").value;state.p=$("p").value;store()}
function fill(){$("m").value=state.m;$("a").value=state.a;$("p").value=state.p}

document.addEventListener("input",function(e){var id=e.target.id;
  if(id==="f"){slider=+e.target.value;drawSlider();return}
  if(id==="m"||id==="a"||id==="p"){slider=null;sync();draw()}});
document.addEventListener("keydown",function(e){if(e.key==="Enter"&&e.target.classList&&e.target.classList.contains("num"))e.target.blur();if(e.key==="Enter"&&e.target.id==="cn")$("save").click()});
document.addEventListener("click",function(e){
  var t=e.target.closest("[data-try],[data-load],[data-del]");
  if(t&&t.dataset.try){$("m").value=t.dataset.try;slider=null;sync();draw();return}
  if(t&&t.dataset.load!==undefined){var c=state.courses[+t.dataset.load];if(!c)return;state.m=c.m;state.a=c.a||"";state.p=c.p||"60";fill();slider=null;store();draw();$("cn").value=c.n;window.scrollTo({top:0,behavior:"smooth"});toast("Loaded "+c.n);return}
  if(t&&t.dataset.del!==undefined){var i=+t.dataset.del,c2=state.courses[i];if(!c2)return;state.courses.splice(i,1);store();drawList();toast("Removed "+c2.n);return}
});
$("save").addEventListener("click",function(){
  var M=parse(state.m,0,100);
  if(M.v===null){toast("Type your midterm first");$("m").focus();return}
  var nm=$("cn").value.trim().slice(0,40)||("Course "+(state.courses.length+1));
  var c={n:nm,m:state.m.trim(),a:state.a.trim(),p:state.p.trim()||"60"};
  var i=state.courses.findIndex(function(x){return x.n.toLowerCase()===nm.toLowerCase()});
  if(i>=0)state.courses[i]=c;else{if(state.courses.length>=30){toast("You can save up to 30 courses");return}state.courses.push(c)}
  store();drawList();$("cn").value="";toast(i>=0?"Updated "+nm:"Saved "+nm);
});
$("reset").addEventListener("click",function(){state.m="";state.a="";state.p="60";slider=null;fill();store();draw();$("m").focus()});
$("share").addEventListener("click",function(){
  var url="https://relulfg.com/grades",M=parse(state.m,0,100),n=M.v===null?undefined:need(M.v,passMark());
  var text=n===undefined?"What do you need on the final to pass? Find out in 10 seconds:":n===null?"Ok I need a miracle on this final 😅 What do you need?":n===0?"I already passed before the final 😎 What do you need?":"I need "+n+" on the final to pass 😬 What do you need?";
  if(navigator.share){navigator.share({title:"Grade calculator · REL",text:text,url:url}).catch(function(){});return}
  var all=text+" "+url;
  if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(all).then(function(){toast("Link copied. Paste it in your group chat")},function(){location.href="https://wa.me/?text="+encodeURIComponent(all)})}
  else location.href="https://wa.me/?text="+encodeURIComponent(all);
});
load();fill();draw();drawList();
if(state.courses.length)$("mine").open=true;
})();
