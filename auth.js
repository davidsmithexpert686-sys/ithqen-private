(function(){
  const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const root=document.getElementById('root'), p=location.pathname, q=new URLSearchParams(location.search);
  const api=async(url,method,body)=>{
    const r=await fetch(url,{method:method||'GET',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'ithqen'},body:body?JSON.stringify(body):undefined});
    let d={};try{d=await r.json()}catch(e){}
    if(!r.ok)throw new Error(d.error||'Something went wrong. Please try again.');return d};
  const F=(id,label,type,extra)=>'<label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+type+'" '+(extra||'')+'>';
  const PW='autocomplete="new-password" minlength="12"';
  function view(title,sub,fields,btn,foot,note){
    root.innerHTML='<div class="panel"><a class="wm" href="/">ITHQEN</a><div class="rule" style="margin:22px 0"></div><h1>'+title+'</h1><p>'+sub+'</p>'+
      (note?'<p class="ok" role="status">'+note+'</p>':'')+
      (fields?'<form id="f" novalidate>'+fields+'<p class="err" id="e" role="alert"></p><button class="btn solid" id="b" type="submit">'+btn+'</button></form>':'')+(foot||'')+'</div>';
    const f=document.getElementById('f'); const first=root.querySelector('input:not([disabled])'); if(first)first.focus(); return f}
  function onSubmit(f,btn,fn){
    f.addEventListener('submit',async e=>{e.preventDefault();const err=document.getElementById('e'),b=document.getElementById('b');err.textContent='';b.disabled=true;
      try{await fn()}catch(x){err.textContent=x.message;b.disabled=false}})}
  const v=id=>document.getElementById(id).value;
  const match=()=>{if(v('pw')!==v('pw2'))throw new Error('The two passwords do not match.')};
  const tok=p.split('/')[2];
  const invalid=m=>view('Link not valid',m,'','','<p><a href="/login">Go to sign in</a></p>');

  if(p==='/login'){
    const f=view('Sign in','Access is by invitation only.',F('em','Email address','email','autocomplete="username"')+F('pw','Password','password','autocomplete="current-password"'),'Sign in',
      '<p class="alt"><a href="/forgot">Forgot your password?</a></p><p class="alt"><a href="/privacy">Privacy policy</a> \u00b7 <a href="/terms">Terms of service</a></p>',q.get('expired')?'Your session ended. Please sign in again.':q.get('reset')?'Password updated. Sign in with your new password.':'');
    onSubmit(f,0,async()=>{await api('/api/login','POST',{email:v('em'),password:v('pw')});location.href='/app'});
  }else if(p==='/setup'){
    const f=view('Create the administrator account','Enter the setup code shown in your server console, then choose your own email and password.',
      F('code','Setup code','text','autocomplete="off"')+F('em','Email address','email','autocomplete="username"')+F('pw','Password (12+ characters)','password',PW)+F('pw2','Confirm password','password',PW),'Create account');
    onSubmit(f,0,async()=>{match();await api('/api/setup','POST',{code:v('code'),email:v('em'),password:v('pw')});location.href='/app'});
  }else if(p==='/forgot'){
    const f=view('Reset your password','Enter your email address and we will send a reset link if the account exists.',F('em','Email address','email','autocomplete="username"'),'Send reset link','<p class="alt"><a href="/login">Back to sign in</a></p>');
    onSubmit(f,0,async()=>{await api('/api/forgot','POST',{email:v('em')});view('Check your email','If an account exists for that address, a reset link is on its way. It works once and expires in one hour.','','','<p class="alt"><a href="/login">Back to sign in</a></p>')});
  }else if(p==='/privacy'||p==='/terms'){
    api('/api/documents/'+p.slice(1)).then(d=>{root.innerHTML='<div class="panel" style="max-width:720px"><a class="wm" href="/">ITHQEN</a><div class="rule" style="margin:22px 0"></div><h1>'+esc(d.title)+'</h1><p>Last updated '+esc(d.updated)+'</p>'+d.sections.map(s=>'<h2 class="dh">'+esc(s.h)+'</h2>'+s.p.map(t=>'<p class="dp">'+esc(t)+'</p>').join('')).join('')+'<p class="alt"><a href="/login">Back to sign in</a></p></div>'}).catch(e=>invalid(e.message));
  }else if(p.startsWith('/invite/')){
    api('/api/invite/'+encodeURIComponent(tok)).then(d=>{
      const f=view('Accept your invitation','Choose a password to activate your private ITHQEN access.',F('em','Email address','email','disabled')+F('pw','Password (12+ characters)','password',PW)+F('pw2','Confirm password','password',PW),'Create account');
      document.getElementById('em').value=d.email;
      onSubmit(f,0,async()=>{match();await api('/api/invite/accept','POST',{token:tok,password:v('pw')});location.href='/app'});
    }).catch(e=>invalid(e.message));
  }else if(p.startsWith('/reset/')){
    api('/api/reset/'+encodeURIComponent(tok)).then(()=>{
      const f=view('Choose a new password','Use at least 12 characters.',F('pw','New password','password',PW)+F('pw2','Confirm password','password',PW),'Update password');
      onSubmit(f,0,async()=>{match();await api('/api/reset','POST',{token:tok,password:v('pw')});location.href='/login?reset=1'});
    }).catch(e=>invalid(e.message));
  }
})();
