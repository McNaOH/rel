(function(){
var b=document.getElementById("share"),u="https://relulfg.com/links";
if(!navigator.share&&!navigator.clipboard)return;
b.hidden=false;
b.addEventListener("click",function(){
  if(navigator.share){navigator.share({title:"REL club",url:u}).catch(function(){});return}
  navigator.clipboard.writeText(u).then(function(){b.textContent="Link copied";setTimeout(function(){b.textContent="Share this page"},2000)}).catch(function(){b.textContent="relulfg.com/links"});
});
})();
