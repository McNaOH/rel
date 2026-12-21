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
  '<section><h2>Try a final grade</h2><label for="f" class="row2"><span>Final: <b id="fv">–</b></span><span id="fr"></span></label><input id="f" type="range" min="0" max="100" step="1" value="60"><p class="note" id="fx"></p></section>'+
  '<section><h2>Class average &amp; curve</h2><div class="two"><label for="a">Class average (midterm)<input id="a" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" maxlength="5" placeholder="–"></label><label for="p">Pass mark<input id="p" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" maxlength="5" value="60"></label></div><p class="err" id="aErr" hidden></p><div id="cls"></div></section>';

function draw(){
  var M=parse($("m").value,0),A=parse($("a").value,0),P=parse($("p").value,1),p=pass();
  $("err").textContent=M.err;$("err").hidden=!M.err;$("box").classList.toggle("bad",!!M.err);
  var ae=A.err||(P.err?"Pass mark: "+P.err:"");$("aErr").textContent=ae;$("aErr").hidden=!ae;
  $("a").classList.toggle("bad",!!A.err);$("p").classList.toggle("bad",!!P.err);
  $("more").hidden=M.v===null;
  var ans=$("ans");
  if(M.v===null){
    ans.innerHTML=M.err?"":'<div class="ans empty"><p>No grade yet? Try one:</p><div class="quick">'+[30,40,50,60,70].map(function(x){return'<button class="chip" type="button" data-try="'+x+'">'+x+"</button>"}).join("")+"</div></div>";
    return;
  }
  var m=M.v,n=need(m,p),best=overall(m,100),h;
  if(n===null)h='<div class="ans no"><p class="t">To pass you would need</p><span class="n">over 100</span><p class="s">Your best possible is '+fmt(best)+". Open “More options” to see if a curve could help.</p></div>";
  else if(n===0)h='<div class="ans good"><p class="t">You need</p><span class="n">0</span><p class="s">You already passed. 🎉</p></div>';
  else{var c=n<=50?"good":n>=75?"hard":"",msg=n<=50?"Very doable.":n>=90?"Very tough, but possible.":n>=75?"Hard, but you can do it.":"Doable. Keep going.";
    h='<div class="ans '+c+'"><p class="t">You need on the final</p><span class="n">'+n+'</span><p class="s">to pass. '+msg+"</p></div>"}
  h+='<p class="facts"><span>Best possible: <b>'+fmt(best)+'</b></span><span>Worst: <b>'+fmt(overall(m,0))+"</b></span>"+(p!==60?"<span>Pass mark: <b>"+fmt(p)+"</b></span>":"")+"</p>";
  ans.innerHTML=h;
  var tg=[p].concat([70,80,90,100].filter(function(t){return t>p})).slice(0,4);
  $("tg").innerHTML=tg.map(function(t){var x=need(m,t);return'<div><div class="a">'+(t===p?"Pass":fmt(t))+'</div><div class="b'+(x===null?' x':'')+'">'+(x===null?"✗":x)+"</div></div>"}).join("");
  if(slider===null)$("f").value=n===null?100:n;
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
  var M=parse($("m").value,0);if(M.v===null)return;
  var m=M.v,f=+$("f").value,o=overall(m,f),ok=o>=pass()-EPS;
  $("fv").textContent=f;
  $("fr").innerHTML="Overall <b>"+fmt(o)+'</b> <span class="badge'+(ok?"":" no")+'">'+(ok?"Pass":"Fail")+"</span>";
  $("fx").textContent=f>=m?"Your final is the better grade, so it counts 60%.":"Your midterm is the better grade, so it counts 60%.";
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
