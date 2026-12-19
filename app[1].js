
(function(){
  const $=id=>document.getElementById(id);
  const fmt=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const now=()=>new Date().toLocaleString([], {dateStyle:'medium',timeStyle:'short'});

  /* Underlying account data. Every figure and status on screen derives from this object. */
  let ACCOUNT={}, ME={permissions:[]};
  const can=p=>ME.permissions.includes(p);
  const available=()=>ACCOUNT.balance-ACCOUNT.held-ACCOUNT.pending;

  let S;
  const fresh=()=>{S={sec:null,adm:{users:[],invites:[],roles:{},me:0,link:null,msg:'',confirm:null},view:'overview',tabs:{},hide:false,nf:'all',files:{},err:'',msg:'',amt:'',wdnew:false,cur:null,wd:[],notes:[],
    prefs:{hide:false,n_account:true,n_security:true,n_withdrawals:true},profile:{email:'',phone:'',address:''},session:null}};
  fresh();
  const push=(cat,title,body)=>S.notes.unshift({cat,title,body,time:now(),read:false});

  const icons={
    overview:'<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 8h6V4h-6z"/>',
    account:'<rect x="3" y="6" width="18" height="13" rx="1"/><path d="M3 10h18"/>',
    transactions:'<path d="M4 7h16M4 12h16M4 17h10"/>',
    security:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    access:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M17 5v6M14 8h6"/>',
    profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'
  };
  const labels={overview:'Overview',account:'My Account',transactions:'Transactions',security:'Security',access:'Access',profile:'Profile'};
  const mask=s=>S.hide?'\u2022\u2022\u2022\u2022\u2022\u2022':s;
  const STAGES=['Verification Required','Awaiting Review','Processing','Completed'];
  const BCLS=['b-ver','b-rev','b-proc','b-done'];
  const TLD=['Documents are needed before the request can be reviewed.','Your documents and destination details are being reviewed.','Verified requests are released to the destination you provided.','Funds have been sent and your balance is updated.'];
  const badge=i=>`<span class="badge ${BCLS[i]}">${STAGES[i]}</span>`;
  const tabs=(v,list)=>{const c=S.tabs[v]||list[0][0];return `<div class="tabs" role="tablist">${list.map(([k,l])=>`<button class="tab" role="tab" aria-selected="${c===k}" data-tab="${v}:${k}">${l}</button>`).join('')}</div>`};
  const tab=(v,d)=>S.tabs[v]||d;
  const dl=rows=>`<dl class="list">${rows.map(([k,v])=>`<div class="row"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const np=`<span class="muted">Not provided</span>`;
  const sw=(k,on,t,m)=>`<div class="row"><div><div class="t">${t}</div><div class="m">${m}</div></div><button class="sw" role="switch" aria-checked="${on}" aria-label="${t}" data-pref="${k}"></button></div>`;
  const uaText=()=>uaOf(navigator.userAgent);
  const uaOf=u=>{
    const b=/Edg\//.test(u)?'Edge':/OPR\//.test(u)?'Opera':/Chrome\//.test(u)?'Chrome':/Firefox\//.test(u)?'Firefox':/Safari\//.test(u)?'Safari':'Browser';
    const o=/Windows/.test(u)?'Windows':/Android/.test(u)?'Android':/iPhone|iPad/.test(u)?'iOS':/Mac OS/.test(u)?'macOS':/Linux/.test(u)?'Linux':'an unknown system';
    return b+' on '+o};

  function head(title,sub,hideBtn){
    return `<div class="top"><div><h1>${title}</h1><p>${sub}</p></div><div class="actions">${hideBtn===false?'':`<button class="ghost" id="hide" aria-pressed="${S.hide}">${S.hide?'Show balances':'Hide balances'}</button>`}<button class="ghost mobout" data-out>Log out</button></div></div>`;
  }
  const emptyBox=(t,m)=>`<div class="list"><div class="empty"><b>${t}</b>${m}</div></div>`;
  const walletCard=()=>`<div class="wallet"><div class="cur"><span>ITHQEN Wallet</span><span>${ACCOUNT.currency}</span></div><div class="n">${mask(fmt(available()))}</div><div class="cur" style="margin:-10px 0 20px"><span>Available balance</span></div>${can('withdrawals:request')?'<button class="btn solid" data-act="wdgo" style="min-height:44px;padding:0 26px">Withdraw</button>':'<span class="muted">Your access level is view-only.</span>'}</div>`;

  /* ---------- Views ---------- */
  const views={
    overview(){
      const unread=S.notes.filter(n=>!n.read).length;
      const cats=[['all','All'],['account','Account'],['security','Security'],['withdrawals','Withdrawals']];
      const shown=S.notes.filter(n=>S.prefs['n_'+n.cat]&&(S.nf==='all'||S.nf===n.cat));
      const active=S.cur?`<div class="card" style="margin-bottom:28px"><div class="actions" style="justify-content:space-between"><div><div class="t">Withdrawal request of ${mask(fmt(S.cur.amount))}</div><div class="muted">Funds are not debited until the request is completed.</div></div><div class="actions">${badge(S.cur.stage)}<button class="ghost" data-act="wdgo">View</button></div></div></div>`:'';
      return head(ACCOUNT.holder,'Account overview')+active+
      `<div class="stats">
        <div class="stat"><span>Total balance</span><b>${mask(fmt(ACCOUNT.balance))}</b></div>
        <div class="stat"><span>Available balance</span><b>${mask(fmt(available()))}</b></div>
        <div class="stat"><span>Pending balance</span><b>${mask(fmt(ACCOUNT.pending))}</b></div>
        <div class="stat"><span>Account status</span><b style="font-size:1.25rem;padding-top:8px"><span class="badge b-done">${ACCOUNT.status}</span></b></div></div>
      <div class="grid"><section><h2 class="s">Digital wallet</h2>${walletCard()}</section>
      <section><div class="actions" style="justify-content:space-between;margin-bottom:14px"><h2 class="s" style="margin:0">Notifications${unread?` <span class="count">${unread}</span>`:''}</h2>${unread?'<button class="link-s" data-act="readall">Mark all read</button>':''}</div>
        <div class="chips">${cats.map(([k,l])=>`<button class="chip" aria-pressed="${S.nf===k}" data-nf="${k}">${l}</button>`).join('')}</div>
        ${shown.length?`<div class="list">${shown.map(n=>`<div class="row note ${n.read?'':'unread'}"><div><div class="t">${n.title}</div><div class="m">${n.body}</div><div class="m">${n.time}</div></div></div>`).join('')}</div>`:emptyBox('No notifications','Account alerts, security notices and withdrawal updates will appear here.')}</section></div>
      <section><h2 class="s">Account activity</h2>${emptyBox('No account activity yet','Transactions will appear here once they are recorded on your account.')}</section>`;
    },
    account(){
      return head('My Account','Details held for this account.')+
      `<div class="grid"><section><h2 class="s">Account details</h2>${dl([
        ['Account holder',esc(ACCOUNT.holder)],['Account currency',ACCOUNT.currency],
        ['Account status',`<span class="badge b-done">${ACCOUNT.status}</span>`],
        ['Identity verification',ACCOUNT.identityVerified?'Completed':'<span class="muted">Not completed</span>'],
        ['Withdrawals',ACCOUNT.identityVerified?'Enabled':'<span class="muted">Require verification</span>']])}</section>
      <section><h2 class="s">Balances</h2>${dl([
        ['Total balance',mask(fmt(ACCOUNT.balance))],['Pending balance',mask(fmt(ACCOUNT.pending))],
        ['Held for withdrawals',mask(fmt(ACCOUNT.held))],['Available balance',`<b>${mask(fmt(available()))}</b>`]])}</section></div>
      <section><div class="actions" style="justify-content:space-between;margin-bottom:14px"><h2 class="s" style="margin:0">Profile information</h2><button class="ghost" data-v="profile">Edit in Profile</button></div>
      ${dl([['Name',esc(ACCOUNT.holder)],['Email address',S.profile.email?esc(S.profile.email):np],['Phone number',S.profile.phone?esc(S.profile.phone):np],['Residential address',S.profile.address?esc(S.profile.address):np]])}</section>`;
    },
    transactions(){
      const t=tab('transactions','history');
      const body={
        history:()=>`<div class="list thead"><div class="row"><span>Date</span><span>Reference</span><span>Description</span><span>Amount</span></div></div>`+
          emptyBox('No transactions yet','Every transaction recorded on this account will appear here with its own reference number.'),
        withdrawals:wdView,
        statements:()=>`<div class="card"><h3>Account statements</h3><p>No statements are available. A statement is issued for a period that contains genuine transactions, and your history is currently empty.</p><button class="btn" disabled style="margin-top:8px">Download statement</button></div>`
      }[t]();
      return head('Transactions','History, withdrawals and statements.')+tabs('transactions',[['history','History'],['withdrawals','Withdrawals'],['statements','Statements']])+body;
    },
    security(){
      const s=S.sec, d=ms=>new Date(ms).toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
      if(!s) return head('Security','Protection for your account.',false)+'<p class="muted">Loading\u2026</p>';
      const others=s.sessions.filter(x=>!x.current).length;
      return head('Security','Protection for your account.',false)+
      `<div class="grid"><section><h2 class="s">Two-factor authentication</h2><div class="list"><div class="row"><div><div class="t">Verification code at sign-in</div><div class="m">Not available yet</div></div><button class="ghost" disabled>Set up</button></div></div>
      <h2 class="s" style="margin-top:32px">Change password</h2>
      <form class="form" id="passform" novalidate><label for="pw_cur">Current password</label><input id="pw_cur" type="password" autocomplete="current-password">
      <label for="pw_new">New password (12+ characters)</label><input id="pw_new" type="password" autocomplete="new-password">
      <label for="pw_new2">Confirm new password</label><input id="pw_new2" type="password" autocomplete="new-password">
      <p class="err" role="alert">${S.err}</p>${S.msg?`<p class="ok">${S.msg}</p>`:''}<button class="btn solid" type="submit">Update password</button></form></section>
      <section><h2 class="s">Login history</h2><div class="list">${s.history.map(h=>`<div class="row"><div><div class="t">${esc(uaOf(h.ua||''))}</div><div class="m">${d(h.at)}</div></div></div>`).join('')||'<div class="empty">No sign-ins recorded.</div>'}</div>
      <h2 class="s" style="margin-top:32px">Devices</h2><div class="list">${s.sessions.map(x=>`<div class="row"><div><div class="t">${esc(uaOf(x.ua||''))}</div><div class="m">Last active ${d(x.last_seen)}</div></div>${x.current?'<span class="badge b-done">This device</span>':''}</div>`).join('')}
      ${others?'<div class="row"><div class="m">'+others+' other session'+(others>1?'s':'')+' signed in.</div><button class="ghost" data-act="revoke-others">Sign out others</button></div>':''}</div></section></div>`;
    },
    access(){
      const A=S.adm, d=ms=>ms?new Date(ms).toLocaleString([], {dateStyle:'medium',timeStyle:'short'}):'\u2014';
      const PT={'account:view':'View account','withdrawals:request':'Request withdrawals','access:manage':'Manage access'};
      const opts=sel=>Object.keys(A.roles).map(k=>`<option value="${k}"${k===sel?' selected':''}>${esc(A.roles[k].label)}</option>`).join('');
      const SB={active:'b-done',suspended:'b-susp',pending:'b-rev',accepted:'b-done',expired:'b-cancel',revoked:'b-cancel'};
      const st=x=>`<span class="badge ${SB[x]}">${x[0].toUpperCase()+x.slice(1)}</span>`;
      const link=A.link?`<div class="card conf"><h3>Invitation created</h3><p>${A.link.emailed?'An email was sent to '+esc(A.link.email)+'.':'Email delivery is not configured, so share this link with '+esc(A.link.email)+' privately.'} The link works once, is shown only now, and expires ${d(A.link.expires_at)}.</p><div class="linkbox"><input id="invlink" readonly value="${esc(A.link.link)}"><button class="ghost" data-adm="copy">Copy</button></div></div>`:'';
      return head('Access','Control who can use this platform.',false)+(A.msg?`<div class="banner">${esc(A.msg)}</div>`:'')+link+
      `<div class="grid"><section><h2 class="s">Invite someone</h2><form class="form" id="iform" novalidate>
        <label for="i_email">Email address</label><input id="i_email" type="email" autocomplete="off">
        <label for="i_role">Access level</label><select id="i_role">${opts('member')}</select>
        <label for="i_hours">Invitation expires after</label><select id="i_hours"><option value="24">24 hours</option><option value="72" selected>3 days</option><option value="168">7 days</option></select>
        <p class="err" role="alert">${S.err}</p><button class="btn solid" type="submit">Create invitation</button></form></section>
      <section><h2 class="s">Access levels</h2><div class="list">${Object.keys(A.roles).map(k=>`<div class="row"><div><div class="t">${esc(A.roles[k].label)}</div><div class="m">${A.roles[k].perms.map(p=>PT[p]).join(', ')}</div></div></div>`).join('')}</div></section></div>
      <section style="margin-bottom:32px"><h2 class="s">Authorised users</h2><div class="list">${A.users.map(u=>{const me=u.id===A.me;return `<div class="row"><div style="min-width:0"><div class="t">${esc(u.email)}${me?' (you)':''}</div><div class="m">Last sign-in ${u.last_login?d(u.last_login):'never'}</div></div><div class="actions">${st(u.status)}
        ${me?'':`<select data-roleuser="${u.id}" aria-label="Access level for ${esc(u.email)}">${opts(u.role)}</select>
        <button class="ghost" data-adm="${u.status==='active'?'suspend':'reactivate'}:${u.id}">${u.status==='active'?'Suspend':'Reactivate'}</button>
        <button class="ghost danger" data-adm="remove:${u.id}">${A.confirm===u.id?'Confirm remove':'Remove'}</button>`}</div></div>`}).join('')}</div></section>
      <section><h2 class="s">Invitations</h2><div class="list">${A.invites.map(i=>`<div class="row"><div style="min-width:0"><div class="t">${esc(i.email)}</div><div class="m">${esc(A.roles[i.role]?A.roles[i.role].label:i.role)} \u00b7 ${i.status==='accepted'?'Accepted '+d(i.accepted_at):'Expires '+d(i.expires_at)}</div></div><div class="actions">${st(i.status)}${i.status==='pending'?`<button class="ghost" data-adm="revoke:${i.id}">Revoke</button>`:''}</div></div>`).join('')||'<div class="empty"><b>No invitations yet</b>Invitations you create will be listed here.</div>'}</div></section>`;
    },
    profile(){
      const t=tab('profile','personal');
      const body={
        personal:()=>`<form class="form" id="pform" novalidate><label>Full name</label><input value="${esc(ACCOUNT.holder)}" disabled>
          <label for="p_email">Email address (used to sign in)</label><input id="p_email" type="email" value="${esc(S.profile.email)}" disabled>
          <label for="p_phone">Phone number</label><input id="p_phone" type="tel" value="${esc(S.profile.phone)}" autocomplete="tel">
          <label for="p_addr">Residential address</label><input id="p_addr" value="${esc(S.profile.address)}" autocomplete="street-address">
          <p class="err" role="alert">${S.err}</p>${S.msg?`<p class="ok">${S.msg}</p>`:''}
          <button class="btn solid" type="submit">Save changes</button><p class="hint" style="margin-top:14px">Changes last for this session only. Nothing is stored or sent.</p></form>`,
        preferences:()=>`<div class="list">${sw('hide',S.prefs.hide,'Hide balances by default','Mask amounts each time you sign in')}
          ${sw('n_account',S.prefs.n_account,'Account alerts','Show account notifications')}
          ${sw('n_security',S.prefs.n_security,'Security notifications','Show sign-in and security notices')}
          ${sw('n_withdrawals',S.prefs.n_withdrawals,'Withdrawal updates','Show status changes to your requests')}
          <div class="row"><div><div class="t">Display currency</div><div class="m">Set by the account</div></div><span>${ACCOUNT.currency}</span></div></div>`,
        help:help,docs:docs
      }[t]();
      return head('Profile','Your information, preferences and help.',false)+tabs('profile',[['personal','Personal'],['preferences','Preferences'],['help','Help and support'],['docs','Documentation']])+body;
    }
  };

  const FAQ=[
    ['Why do I need to verify my identity before withdrawing?','We confirm that the person requesting a withdrawal is the account holder and that the destination belongs to them. This protects your funds from unauthorised withdrawals.'],
    ['When does my balance change after a withdrawal?','Only when the request reaches Completed. While it is under review, your balance is not debited.'],
    ['What do the withdrawal statuses mean?','Verification Required: documents are needed. Awaiting Review: your documents are being checked. Processing: the verified request is being released. Completed: funds have been sent.'],
    ['Are there any fees?','No fees are recorded against this account. If one ever applies, its amount, purpose and authorised payment channel will be shown before you take any action, and no payment is needed to complete verification.'],
    ['Why is my transaction history empty?','Only genuine transactions are listed, and none have been recorded on this account yet.'],
    ['Is the information I enter saved?','In this version, details you enter last for the current session only and are not stored or transmitted.'],
    ['How can I tell a message really comes from ITHQEN?','ITHQEN never asks for your passcode, and requests for payment are only valid through channels listed on your Withdrawals page.']
  ];
  function help(){
    return `<div class="card"><h3>Contact support</h3><p>No support channels are configured for this account yet, so there is no email address, phone number or message form to show. They will appear here once available.</p><p>When you do contact support, have your withdrawal reference ready if your question is about a request.</p></div>
    <h2 class="s">Frequently asked questions</h2><input id="faqs" type="search" placeholder="Search questions" aria-label="Search questions">
    <div id="faq">${FAQ.map(([q,a])=>`<details class="faq"><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`;
  }
  function docs(){
    const fees=ACCOUNT.charges.length?'':'No fees are recorded against this account. Holding a balance, withdrawing and statements carry no charge in the account data. Should a charge ever apply, we will show its amount, purpose and authorised payment channel before you act.';
    return `<div class="card"><h3>Fee information</h3><p>${fees}</p></div>
    <div class="card"><div class="actions" style="justify-content:space-between"><h3 style="margin:0">Privacy policy</h3><span class="muted">Not yet published</span></div><p style="margin-top:10px">The full policy is supplied by ITHQEN’s operator and isn’t linked yet. In the meantime: this app holds your name from the account, plus an email, phone or address only if you enter them. They stay in your browser’s memory for the session and are not sent anywhere.</p></div>
    <div class="card"><div class="actions" style="justify-content:space-between"><h3 style="margin:0">Terms of service</h3><span class="muted">Not yet published</span></div><p style="margin-top:10px">The terms are supplied by ITHQEN’s operator and aren’t linked yet. They will be available here once published.</p></div>`;
  }

  /* ---------- Withdrawal workflow ---------- */
  const REQS=[['id','Government-issued photo ID','Passport, driver’s licence or national ID card, with all four corners visible.'],
    ['addr','Proof of address','A utility bill or bank statement dated within the last three months.'],
    ['own','Proof of destination ownership','A statement or screenshot showing your name and the receiving account.']];
  const steps=i=>`<ol class="steps">${['Amount','Destination','Verification','Status'].map((t,n)=>`<li class="${n<=i?'on':''}">${t}</li>`).join('')}</ol>`;
  const last4=a=>a.replace(/[\s-]/g,'').slice(-4);
  function wdView(){
    if(!S.cur&&!S.wdnew){
      return `<div class="actions" style="justify-content:space-between;margin-bottom:16px"><h2 class="s" style="margin:0">Withdrawal requests</h2>${can('withdrawals:request')?'<button class="btn solid" data-act="new" style="min-height:44px">New withdrawal</button>':''}</div>`+
        (S.wd.length?`<div class="list">${S.wd.map(w=>`<div class="row"><div><div class="t">${mask(fmt(w.amount))}</div><div class="m">${w.ref?w.ref+' · ':''}${esc(w.dest.bank)} ending ${esc(last4(w.dest.acct))}</div></div><span class="badge b-cancel">Cancelled</span></div>`).join('')}</div>`:emptyBox('No withdrawal requests','Your requests and their status will be listed here.'));
    }
    if(!S.cur) return steps(0)+`<form class="form" id="wform" novalidate><label for="amt">Amount to withdraw (${ACCOUNT.currency})</label>
      <div class="field"><span>$</span><input id="amt" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${esc(S.amt)}"></div>
      <p class="err" role="alert">${S.err}</p><p class="hint">Available to withdraw: ${mask(fmt(available()))}</p>
      <div class="actions"><button class="btn solid" type="submit">Continue</button><button class="ghost" type="button" data-act="exit">Cancel</button></div></form>`;
    const r=S.cur;
    if(r.step==='dest'){const d=r.dest;return steps(1)+`<form class="form" id="dform" novalidate>
      <p class="hint">Withdrawing <b>${fmt(r.amount)}</b>. Enter the account that will receive the funds.</p>
      <label for="d_bank">Bank name</label><input id="d_bank" value="${esc(d.bank||'')}">
      <label for="d_name">Account holder name</label><input id="d_name" value="${esc(d.name||'')}" placeholder="Must match ${esc(ACCOUNT.holder)}">
      <label for="d_acct">Account number or IBAN</label><input id="d_acct" value="${esc(d.acct||'')}" autocomplete="off">
      <label for="d_swift">SWIFT/BIC code (optional)</label><input id="d_swift" value="${esc(d.swift||'')}">
      <label for="d_country">Country of the bank</label><input id="d_country" value="${esc(d.country||'')}">
      <p class="err" role="alert">${S.err}</p><div class="actions"><button class="btn solid" type="submit">Continue to verification</button><button class="ghost" type="button" data-act="back-amt">Back</button></div></form>`}
    const dest=`${esc(r.dest.bank)}, ${esc(r.dest.country)}, ending ${esc(last4(r.dest.acct))}`;
    const charges=`<div class="card"><h3>Processing charges</h3><p>${ACCOUNT.charges.length?'':'No processing charge applies to this withdrawal request.'}</p><p>If a charge applies to your account, its amount, purpose and authorised payment channel will be shown here. No payment is required to complete verification, and ITHQEN will never ask you to pay through a channel that isn’t listed on this page.</p></div>`;
    const why=`<div class="card"><h3>Why verification is required</h3><p>Before a withdrawal can be processed, we confirm that the person requesting it is the account holder and that the destination belongs to them. This protects your funds from unauthorised withdrawals.</p><p>Your balance is not changed until the withdrawal is completed.</p></div>`;
    if(r.step==='verify'){const ready=REQS.every(q=>S.files[q[0]]);
      return steps(2)+`<div class="card"><div class="actions" style="justify-content:space-between;margin-bottom:12px"><h3 style="margin:0">Request status</h3>${badge(0)}</div>
        ${dl([['Amount',fmt(r.amount)],['Destination',dest],['Next required action','Upload the three documents below, then submit for review.']])}</div>${why}
        <div class="card"><h3>Verification requirements</h3>${REQS.map(q=>`<div class="req"><div><div class="t">${q[1]}</div><div class="m">${q[2]}</div></div><input class="file" type="file" accept="image/*,.pdf" data-f="${q[0]}" aria-label="Upload ${q[1]}"></div>`).join('')}
        <div class="actions" style="margin-top:18px"><button class="btn solid" data-act="submitv" id="submitv" ${ready?'':'disabled'}>Submit for review</button><button class="ghost" data-act="back-dest">Back</button><button class="ghost" data-act="cancel">Cancel request</button></div>
        <p class="hint" style="margin:14px 0 0">Prototype: files are not uploaded or stored anywhere.</p></div>${charges}`}
    const nextA=['Upload your documents.','No action needed. This page updates when the review finishes.','No action needed. Funds are being released.','No action needed. The withdrawal is complete.'][r.stage];
    return steps(3)+`<div class="card conf"><h3>Request submitted</h3><p>Your withdrawal request has been received and is now under review. Keep this reference for any enquiry.</p>
      ${dl([['Reference',`<b>${r.ref}</b>`],['Amount',fmt(r.amount)],['Destination',dest],['Status',badge(r.stage)],['Next required action',nextA]])}</div>
      <div class="card"><h3>Progress</h3><ol class="tl">${STAGES.map((s,i)=>`<li class="${i<r.stage?'done':i===r.stage?'cur':''}"><b>${s}</b><span>${TLD[i]}</span></li>`).join('')}</ol></div>${charges}
      ${r.stage<2?'<div class="actions"><button class="ghost" data-act="cancel">Cancel request</button></div>':''}`;
  }
  const wdOpen=()=>{if(!can('withdrawals:request'))return;S.view='transactions';S.tabs.transactions='withdrawals';if(!S.cur)S.wdnew=true;S.err='';S.amt='';render()};

  /* ---------- Rendering ---------- */
  const navHtml=()=>Object.keys(labels).filter(k=>k!=='access'||can('access:manage')).map(k=>`<button class="nav" data-v="${k}"${S.view===k?' aria-current="page"':''}><svg viewBox="0 0 24 24">${icons[k]}</svg>${labels[k]}</button>`).join('');
  function render(){
    $('view').innerHTML='<div class="view">'+views[S.view]()+'</div>';
    $('nav').innerHTML=navHtml(); $('mob').innerHTML=navHtml();
    S.msg=''; window.scrollTo(0,0);
  }
    const go=(v,t)=>{S.view=v;if(t)S.tabs[v]=t;S.err='';S.msg='';render();if(v==='security')loadSec();if(v==='access')loadAdm()};


  async function api(url,method,body){
    const r=await fetch(url,{method:method||'GET',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'ithqen'},body:body?JSON.stringify(body):undefined});
    let d={};try{d=await r.json()}catch(e){}
    if(r.status===401){location.href='/login?expired=1';throw new Error('Signed out')}
    if(!r.ok)throw new Error(d.error||'Something went wrong.');return d}
  const loadSec=()=>api('/api/me/security').then(d=>{S.sec=d;if(S.view==='security')render()}).catch(()=>{});
  const loadAdm=()=>Promise.all([api('/api/admin/users'),api('/api/admin/invitations')]).then(([u,i])=>{
    Object.assign(S.adm,{users:u.users,roles:u.roles,me:u.me,invites:i});if(S.view==='access')render()}).catch(x=>{S.adm.msg=x.message;if(S.view==='access')render()});
  function admAct(s){
    const [a,id]=s.split(':'),A=S.adm;
    if(a==='copy'){const i=$('invlink');i.select();(navigator.clipboard?navigator.clipboard.writeText(i.value):Promise.resolve()).catch(()=>{});return}
    if(a==='remove'&&A.confirm!==Number(id)){A.confirm=Number(id);return render()}
    A.confirm=null;A.msg='';
    const url={revoke:`/api/admin/invitations/${id}/revoke`,suspend:`/api/admin/users/${id}/suspend`,reactivate:`/api/admin/users/${id}/reactivate`,remove:`/api/admin/users/${id}/remove`}[a];
    api(url,'POST',{}).catch(x=>{A.msg=x.message}).then(loadAdm)}
  async function boot(){
    try{ME=await api('/api/me');ACCOUNT=await api('/api/account')}catch(e){return}
    fresh();S.profile.email=ME.email;S.hide=S.prefs.hide;
    push('security','Signed in','You signed in on '+uaText()+'.');
    if(!ACCOUNT.identityVerified)push('account','Identity verification not completed','Verification is required before a withdrawal can be processed.');
    render();
  }
  boot();

  document.addEventListener('click',e=>{
    const t=e.target,c=s=>t.closest(s);
    if(c('[data-out]')){api('/api/logout','POST',{}).catch(()=>{}).then(()=>{location.href='/'});return}
    let n;
    if(n=c('[data-v]')){go(n.dataset.v);return}
    if(n=c('[data-adm]')){admAct(n.dataset.adm);return}
    if(n=c('[data-tab]')){const[v,k]=n.dataset.tab.split(':');S.tabs[v]=k;S.err='';render();return}
    if(n=c('[data-nf]')){S.nf=n.dataset.nf;render();return}
    if(n=c('[data-pref]')){const k=n.dataset.pref;S.prefs[k]=!S.prefs[k];if(k==='hide')S.hide=S.prefs.hide;render();return}
    if(c('#hide')){S.hide=!S.hide;render();return}
    if(!(n=c('[data-act]')))return;
    const a=n.dataset.act,r=S.cur;
    if(a==='wdgo')return wdOpen();
    if(a==='new'){S.wdnew=true;S.err='';S.amt='';return render()}
    if(a==='exit'){S.wdnew=false;S.err='';return render()}
    if(a==='revoke-others'){api('/api/me/sessions/revoke-others','POST',{}).then(loadSec);return}
    if(a==='readall'){S.notes.forEach(x=>x.read=true);return render()}
    if(a==='back-amt'){S.amt=String(r.amount);S.cur=null;S.wdnew=true;S.err='';return render()}
    if(a==='back-dest'){r.step='dest';S.err='';return render()}
    if(a==='submitv'){r.stage=1;r.step='track';r.ref='WD-'+Date.now().toString(36).toUpperCase();
      push('withdrawals','Withdrawal request submitted',`${fmt(r.amount)} · reference ${r.ref}. Status: Awaiting Review.`);return render()}
    if(a==='cancel'){S.wd.unshift(Object.assign({},r));S.cur=null;S.files={};S.amt='';
      push('withdrawals','Withdrawal request cancelled',`${fmt(r.amount)}${r.ref?' · reference '+r.ref:''}. Your balance was not changed.`);return render()}
  });
  document.addEventListener('change',e=>{
    const f=e.target.dataset&&e.target.dataset.f; if(!f)return;
    S.files[f]=e.target.files.length>0;
    const b=$('submitv'); if(b)b.disabled=!REQS.every(q=>S.files[q[0]]);
  });
  document.addEventListener('change',e=>{const id=e.target.dataset&&e.target.dataset.roleuser;if(!id)return;
    S.adm.msg='';api('/api/admin/users/'+id+'/role','POST',{role:e.target.value}).catch(x=>{S.adm.msg=x.message}).then(loadAdm)});
  document.addEventListener('input',e=>{
    if(e.target.id!=='faqs')return;
    const q=e.target.value.toLowerCase();
    document.querySelectorAll('#faq details').forEach(d=>d.style.display=d.textContent.toLowerCase().includes(q)?'':'none');
  });
  document.addEventListener('submit',e=>{
    const id=e.target.id; if(!['wform','dform','pform','iform','passform'].includes(id))return; e.preventDefault();
    const v=x=>($(x).value||'').trim();
    if(id==='wform'){
      S.amt=$('amt').value; const raw=S.amt.replace(/[,\s$]/g,''); let m='';
      if(!raw)m='Enter the amount you want to withdraw.';
      else if(!/^\d+(\.\d{1,2})?$/.test(raw))m='Enter a number with up to two decimal places.';
      else if(parseFloat(raw)<=0)m='The amount must be greater than $0.00.';
      else if(parseFloat(raw)>available())m='The amount is more than your available balance of '+fmt(available())+'.';
      S.err=m; if(m)return render2('amt');
      S.cur={step:'dest',amount:parseFloat(raw),dest:{},stage:0,ref:null};S.wdnew=false;S.files={};S.err='';return render();
    }
    if(id==='dform'){
      const d={bank:v('d_bank'),name:v('d_name'),acct:v('d_acct'),swift:v('d_swift'),country:v('d_country')};S.cur.dest=d;let m='',f='d_bank';
      if(!d.bank)m='Enter the name of the receiving bank.';
      else if(!d.name){m='Enter the account holder name.';f='d_name'}
      else if(d.name.toLowerCase().replace(/\s+/g,' ')!==ACCOUNT.holder.toLowerCase()){m='The account holder name must match the name on your ITHQEN account: '+ACCOUNT.holder+'.';f='d_name'}
      else if(!/^[A-Za-z0-9 -]{6,34}$/.test(d.acct)){m='Enter a valid account number or IBAN (6 to 34 letters and numbers).';f='d_acct'}
      else if(d.swift&&!/^[A-Za-z]{6}[A-Za-z0-9]{2}([A-Za-z0-9]{3})?$/.test(d.swift)){m='A SWIFT/BIC code has 8 or 11 characters.';f='d_swift'}
      else if(!d.country){m='Enter the country of the bank.';f='d_country'}
      S.err=m; if(m)return render2(f);
      S.cur.step='verify';S.err='';return render();
    }
    if(id==='iform'){const email=v('i_email').toLowerCase();
      if(!/^\S+@\S+\.\S+$/.test(email)){S.err='Enter a valid email address.';return render2('i_email')}
      S.err='';api('/api/admin/invitations','POST',{email,role:v('i_role'),hours:v('i_hours')}).then(d=>{S.adm.link=Object.assign({email},d);S.adm.msg='';return loadAdm()}).catch(x=>{S.err=x.message;render2('i_email')});return}
    if(id==='passform'){if($('pw_new').value!==$('pw_new2').value){S.err='The two new passwords do not match.';return render2('pw_new')}
      api('/api/me/password','POST',{current:$('pw_cur').value,next:$('pw_new').value}).then(()=>{S.err='';S.msg='Password updated. Your other sessions were signed out.';return loadSec()}).catch(x=>{S.err=x.message;render2('pw_cur')});return}
    
const em=v('p_email'),ph=v('p_phone'); let m='';
    if(em&&!/^\S+@\S+\.\S+$/.test(em))m='Enter a valid email address.';
    else if(ph&&!/^\+?[\d\s()-]{7,}$/.test(ph))m='Enter a valid phone number.';
    if(m){S.err=m;return render2('p_email')}
    S.profile={email:em,phone:ph,address:v('p_addr')};S.err='';S.msg='Saved for this session.';
    if(em)push('account','Profile updated','Your contact details were updated.');render();S.msg='';
  });
  function render2(focus){const y=window.scrollY;const keep={};document.querySelectorAll('#view input').forEach(i=>{if(i.id)keep[i.id]=i.value});
    const msg=S.msg;render();window.scrollTo(0,y);Object.keys(keep).forEach(k=>{const i=$(k);if(i&&!i.disabled)i.value=keep[k]});S.msg=msg;const i=$(focus);if(i)i.focus()}
})();
