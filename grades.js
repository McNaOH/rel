/* REL grade calculator · relulfg.com/grades
   Roumieh (ULFG2) rule: overall = 60% of the higher grade + 40% of the lower one (midterm vs final). */
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
var KEY="rel_grades_v2",EPS=1e-9,slider=null,toastT=0;

function overall(m,f){return 0.6*Math.max(m,f)+0.4*Math.min(m,f)}
/* smallest whole final grade (0..100) giving overall >= t, or null if impossible */
function need(m,t){
  if(overall(m,100)<t-EPS)return null;
  var f=(t-0.6*m)/0.4;
  if(f>m)f=(t-0.4*m)/0.6;
  f=Math.min(100,Math.max(0,Math.ceil(f-EPS)));
  while(f>0&&overall(m,f-1)>=t-EPS)f--;
  while(f<100&&overall(m,f)<t-EPS)f++;
  return f;
}
function fmt(v){return String(Math.round(v*10)/10)}
/* accepts "45", "12.5", "12,5"; returns {v, err} */
function parse(raw,lo){
  var s=String(raw==null?"":raw).trim().replace(",",".");
  if(s==="")return{v:null,err:""};
  if(/^-/.test(s))return{v:null,err:"Grades can't be negative."};
  if(!/^\d{1,3}(\.\d{0,2})?$/.test(s))return{v:null,err:"Type a number, like 45."};
  var v=parseFloat(s);
  if(v<lo||v>100)return{v:null,err:"Use a grade from "+lo+" to 100."};
  return{v:v,err:""};
}
function save(){try{localStorage.setItem(KEY,JSON.stringify({m:$("m").value,a:$("a").value,p:$("p").value}))}catch(e){}}
function toast(t){var el=$("toast");el.textContent=t;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){el.hidden=true},2200)}
function pass(){var P=parse($("p").value,1);return P.v===null?60:P.v}

$("moreBody").innerHTML=
  '<section><h2>Aiming higher?</h2><div class="tg" id="tg"></div><p class="note">Grade you need on the final for each overall result. ✗ means not possible.</p></section>'+
  '<section><h2>Class average &amp; curve</h2><div class="two"><label for="a">Class average (midterm)<input id="a" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" maxlength="5" placeholder="–"></label><label for="p">Pass mark<input id="p" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" maxlength="5" value="60"></label></div><p class="err" id="aErr" hidden></p><div id="cls"></div></section>';

function draw(){
  var M=parse($("m").value,0),A=parse($("a").value,0),P=parse($("p").value,1),p=pass();
  $("err").textContent=M.err;$("err").hidden=!M.err;$("box").classList.toggle("bad",!!M.err);
  var ae=A.err||(P.err?"Pass mark: "+P.err:"");$("aErr").textContent=ae;$("aErr").hidden=!ae;
  $("a").classList.toggle("bad",!!A.err);$("p").classList.toggle("bad",!!P.err);
  $("more").hidden=M.v===null;$("story").hidden=M.v===null;
  var ans=$("ans");
  if(M.v===null){
    ans.innerHTML=M.err?"":'<div class="ans empty"><p>No grade yet? Try one:</p><div class="quick">'+[30,40,50,60,70].map(function(x){return'<button class="chip" type="button" data-try="'+x+'">'+x+"</button>"}).join("")+"</div></div>";
    return;
  }
  var m=M.v,n=need(m,p),best=overall(m,100),h,lvl;
  if(n===null){lvl="Not possible this time";
    h='<div class="ans no"><p class="t">To pass you would need</p><span class="n">over 100</span><p class="s">Even a perfect final gives you '+fmt(best)+'.</p><span class="lvl">'+lvl+'</span></div>';}
  else if(n===0){lvl="Already passed";
    h='<div class="ans"><p class="t">You need on the final</p><span class="n">0</span><p class="s">You pass whatever happens.</p><span class="lvl">'+lvl+" 🎉</span></div>";}
  else{lvl=n<=50?"Easy":n<75?"Doable":n<90?"Hard":"Very hard";
    h='<div class="ans"><p class="t">You need on the final</p><span class="n">'+n+'</span><p class="s">to pass with '+fmt(p)+'</p><span class="lvl">'+lvl+"</span></div>";}
  if(n===null)h+='<div class="duo"><div class="box"><p class="k">Best possible</p><p class="v">'+fmt(best)+'</p><p class="s">with 100 on the final</p></div><div class="box pass"><p class="k">Missing</p><p class="v">'+fmt(p-best)+'</p><p class="s">points to reach '+fmt(p)+"</p></div></div>";
  else h+='<div class="duo"><div class="box pass"><p class="k">'+(n===0?"Worst case":"Just passing")+'</p><p class="v">'+fmt(overall(m,n))+'</p><p class="s">with '+n+' on the final</p></div><div class="box"><p class="k">Best possible</p><p class="v">'+fmt(best)+'</p><p class="s">with 100 on the final</p></div></div>';
  h+='<div class="zone"><h2>Drag to try any final grade</h2><p class="hint">'+(n===null?"No final grade reaches the pass mark.":"Everything from "+n+" up is your pass zone.")+'</p><div class="read"><span class="f">Final <b id="fv">–</b></span><span class="o">Overall <b id="fo">–</b><span class="tag" id="ft"></span></span></div><input id="f" type="range" min="0" max="100" step="1" aria-label="Final exam grade"><div class="scale"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div><div class="legend"><span><i style="background:#E8C9CC"></i>Fail</span><span><i style="background:#800020"></i>Pass</span></div></div>';
  ans.innerHTML=h;
  var cut=n===null?100:n;$("f").style.setProperty("--trk",n===null?"#E8C9CC":"linear-gradient(90deg,#E8C9CC 0 "+cut+"%,#800020 "+cut+"% 100%)");
  $("f").value=slider===null?(n===null?100:n):slider;
  var tg=[p].concat([70,80,90,100].filter(function(t){return t>p})).slice(0,4);
  $("tg").innerHTML=tg.map(function(t){var x=need(m,t);return'<div><div class="a">'+(t===p?"Pass":fmt(t))+'</div><div class="b'+(x===null?' x':'')+'">'+(x===null?"✗":x)+"</div></div>"}).join("");
  drawSlider();
  var ch="";
  if(A.v!==null){
    var a=A.v,d=m-a,shift=Math.max(0,p-a),mc=Math.min(100,m+shift),nc=need(mc,p);
    ch='<div class="cls"><p>You are <b>'+fmt(Math.abs(d))+" "+(Math.abs(d)===1?"point":"points")+" "+(d>=0?"above":"below")+"</b> the class average.</p>";
    if(shift>0)ch+="<p>If the prof adds "+fmt(shift)+" points to everyone (class average → "+fmt(p)+"), you'd need <b>"+(nc===null?"over 100":nc)+"</b> on the final instead of "+(n===null?"over 100":n)+'.</p><p class="note">Only an estimate. A curve is up to your prof.</p>';
    else ch+='<p class="note">The class is already at the pass mark, so a curve is unlikely.</p>';
    ch+="</div>";
  }
  $("cls").innerHTML=ch;
}
function drawSlider(){
  var M=parse($("m").value,0),r=$("f");if(M.v===null||!r)return;
  var m=M.v,f=+r.value,o=overall(m,f),ok=o>=pass()-EPS;
  $("fv").textContent=f;$("fo").textContent=fmt(o);
  var t=$("ft");t.textContent=ok?"Pass":"Fail";t.className="tag"+(ok?"":" no");
}

document.addEventListener("input",function(e){var id=e.target.id;
  if(id==="f"){slider=+e.target.value;drawSlider();return}
  if(id==="m"||id==="a"||id==="p"){if(id==="m")slider=null;save();draw()}});
document.addEventListener("keydown",function(e){if(e.key==="Enter"&&e.target.tagName==="INPUT")e.target.blur()});
document.addEventListener("click",function(e){var t=e.target.closest("[data-try]");if(t){$("m").value=t.dataset.try;slider=null;save();draw()}});
$("clear").addEventListener("click",function(){$("m").value="";$("a").value="";$("p").value="60";slider=null;save();draw();$("m").focus()});
$("share").addEventListener("click",function(){
  var url="https://relulfg.com/grades",M=parse($("m").value,0),n=M.v===null?undefined:need(M.v,pass());
  var text=n===undefined?"What do you need on the final to pass? Check in 10 seconds:":n===null?"I need a miracle on this final 😅 What do you need?":n===0?"I already passed before the final 😎 What do you need?":"I need "+n+" on the final to pass 😬 What do you need?";
  if(navigator.share){navigator.share({title:"What do you need on the final?",text:text,url:url}).catch(function(){});return}
  var all=text+" "+url;
  if(navigator.clipboard&&window.isSecureContext)navigator.clipboard.writeText(all).then(function(){toast("Link copied. Paste it in your group chat")},function(){location.href="https://wa.me/?text="+encodeURIComponent(all)});
  else location.href="https://wa.me/?text="+encodeURIComponent(all);
});

/* story image: 1080x1920 PNG in REL colours, shared or downloaded */
function storyImage(cb){
  var M=parse($("m").value,0),n=M.v===null?undefined:need(M.v,pass());
  var c=document.createElement("canvas");c.width=1080;c.height=1920;var x=c.getContext("2d");
  var FB="'Hanken Grotesk',system-ui,sans-serif",FD="'Fraunces',Georgia,serif";
  function rr(X,Y,W,H,R,col){x.fillStyle=col;x.beginPath();x.moveTo(X+R,Y);x.arcTo(X+W,Y,X+W,Y+H,R);x.arcTo(X+W,Y+H,X,Y+H,R);x.arcTo(X,Y+H,X,Y,R);x.arcTo(X,Y,X+W,Y,R);x.closePath();x.fill()}
  x.fillStyle="#F8F6F1";x.fillRect(0,0,1080,1920);
  var img=new Image();img.onload=go;img.onerror=go;img.src="/grades-logo-lg.png";
  function go(){
    if(img.naturalWidth)x.drawImage(img,96,120,img.naturalWidth*0.75,180);
    x.fillStyle="#800020";x.font="700 34px "+FB;x.fillText("FINALS  •  ULFG II",96,420);
    x.fillStyle="#3A0A14";x.font="600 96px "+FD;x.fillText("What do I need",96,540);x.fillText("on the final?",96,650);
    rr(96,740,888,680,48,"#800020");x.textAlign="center";
    x.fillStyle="#E8C9CC";x.font="600 44px "+FB;x.fillText(n===undefined?"Find your number":n===null?"I would need":"I need",540,850);
    x.fillStyle="#FFFFFF";x.font="800 "+(n===null?150:340)+"px "+FB;x.fillText(n===undefined?"?":n===null?"over 100":String(n),540,n===null?1150:1200);
    x.fillStyle="#E8C9CC";x.font="600 44px "+FB;x.fillText(n===0?"I already passed":"on the final to pass",540,1330);
    x.fillStyle="#3A0A14";x.font="700 54px "+FB;x.fillText("What do you need?",540,1580);
    rr(250,1630,580,110,55,"#800020");x.fillStyle="#FFFFFF";x.font="800 46px "+FB;x.fillText("relulfg.com/grades",540,1702);
    x.fillStyle="#665A5D";x.font="500 32px "+FB;x.fillText("By REL, the entrepreneurship club of ULFG II",540,1830);
    c.toBlob(function(b){cb(b)},"image/png");
  }
}
$("story").addEventListener("click",function(){
  var btn=this;btn.disabled=true;
  var run=function(){storyImage(function(b){btn.disabled=false;if(!b){toast("Could not make the image");return}
    var file=null;try{file=new File([b],"my-final-grade.png",{type:"image/png"})}catch(e){}
    if(file&&navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:"What do you need on the final?"}).catch(function(){});return}
    var u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download="my-final-grade.png";document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},4000);toast("Image saved. Post it on your story")})};
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(run,run);else run();
});

/* start: ?m=45 from the home page wins, else the last visit */
var q=null;try{q=new URLSearchParams(location.search).get("m")}catch(e){}
var s={};try{s=JSON.parse(localStorage.getItem(KEY)||"{}")||{}}catch(e){}
$("m").value=q!==null&&parse(q,0).v!==null?q:(typeof s.m==="string"?s.m:"");
if(typeof s.a==="string")$("a").value=s.a;
if(typeof s.p==="string"&&s.p)$("p").value=s.p;
if(q!==null){try{history.replaceState(null,"",location.pathname)}catch(e){}save()}
draw();
window.__relGrade={overall:overall,need:need};
})();
