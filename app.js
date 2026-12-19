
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
  const fresh=()=>{S={bell:false,up:null,draft:null,sec:null,adm:{users:[],invites:[],roles:{},me:0,link:null,msg:'',confirm:null},view:'overview',tabs:{},hide:false,nf:'all',files:{},err:'',msg:'',amt:'',wdnew:false,cur:null,wd:[],notes:[],
    prefs:{hide:false,n_account:true,n_security:true,n_withdrawals:true},profile:{email:'',phone:'',address:''},session:null}};
  fresh();
  const push=()=>{};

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

  const eyeIcon=h=>h?'<path d="M3 3l18 18M10.6 6.2A9.8 9.8 0 0112 6c5 0 8.5 4.2 9.5 6-.5 1-1.6 2.5-3.3 3.8M6.5 7.6C4.6 8.9 3.3 10.7 2.5 12c1 1.8 4.5 6 9.5 6 1.4 0 2.7-.3 3.8-.8"/>':'<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>';
  const logoutMob='<div class="mob-only" style="margin-top:28px"><button class="btn logout" data-out>Log out</button></div>';
  function mobHome(){
    const qa=[can('withdrawals:request')?['wdgo','Withdraw','<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',1]:null,
      ['transactions:history','History','<path d="M4 7h16M4 12h16M4 17h10"/>'],
      ['transactions:statements','Statements','<path d="M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6"/>'],
      ['security','Security','<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'],
      ['profile:help','Help','<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1-1.5 2.2M12 17h.01"/>']].filter(Boolean);
    return `<div class="mob-only"><div class="bal-card"><div class="bal-top"><span>Available balance</span><button class="eye" data-hide aria-label="${S.hide?'Show':'Hide'} balances" aria-pressed="${S.hide}"><svg viewBox="0 0 24 24">${eyeIcon(S.hide)}</svg></button></div>
      <div class="bal-amt">${mask(fmt(available()))}</div>
      <div class="bal-meta"><div><span>Total</span><b>${mask(fmt(ACCOUNT.balance))}</b></div><div><span>Pending</span><b>${mask(fmt(ACCOUNT.pending))}</b></div><span class="badge b-done">${ACCOUNT.status}</span></div></div>
      <div class="qa">${qa.map(i=>`<button ${i[3]?`data-act="${i[0]}"`:`data-go="${i[0]}"`}><i><svg viewBox="0 0 24 24">${i[2]}</svg></i>${i[1]}</button>`).join('')}</div></div>`;
  }
  function recentHtml(){
    const t=(ACCOUNT.transactions||[]).slice(0,5);
    return t.length?`<div class="list">${t.map(x=>`<div class="row"><div style="min-width:0"><div class="t">${esc(x.description)}</div><div class="m">${esc(x.ref)} · ${new Date(x.at).toLocaleDateString([], {dateStyle:'medium'})}</div></div><div class="a">${mask(fmt(x.amount))}</div></div>`).join('')}</div>`:emptyBox('No account activity yet','Transactions will appear here once they are recorded on your account.');
  }
  function head(title,sub,hideBtn){
    return `<div class="top"><div class="tl-wrap">${S.view==='overview'?'<div class="avatar mob-only">'+esc(ACCOUNT.holder.charAt(0))+'</div>':''}<div><h1>${title}</h1><p>${sub}</p></div></div><div class="actions"><div class="bellwrap" id="bellwrap">${bellHtml()}</div>${hideBtn===false?'':`<button class="ghost" data-hide aria-pressed="${S.hide}">${S.hide?'Show balances':'Hide balances'}</button>`}<button class="ghost mobout" data-out>Log out</button></div></div>`;
  }
  const emptyBox=(t,m)=>`<div class="list"><div class="empty"><b>${t}</b>${m}</div></div>`;
  const walletCard=()=>`<div class="wallet"><div class="cur"><span>ITHQEN Wallet</span><span>${ACCOUNT.currency}</span></div><div class="n">${mask(fmt(available()))}</div><div class="cur" style="margin:-10px 0 20px"><span>Available balance</span></div>${can('withdrawals:request')?'<button class="btn solid" data-act="wdgo" style="min-height:44px;padding:0 26px">Withdraw</button>':'<span class="muted">Your access level is view-only.</span>'}</div>`;

  /* ---------- Views ---------- */
  const views={
    overview(){
      const unread=S.notes.filter(n=>!n.read).length;
      const cats=[['all','All'],['account','Account'],['security','Security'],['withdrawals','Withdrawals']];
      const shown=S.notes.filter(n=>S.prefs['n_'+n.cat]&&(S.nf==='all'||S.nf===n.cat));
      const active=curW()?`<div class="card" style="margin-bottom:28px"><div class="actions" style="justify-content:space-between"><div><div class="t">Withdrawal request of ${mask(fmt(curW().amount))}</div><div class="muted">Funds are not debited until the request is completed.</div></div><div class="actions">${badge(curW().stage)}<button class="ghost" data-act="wdgo">View</button></div></div></div>`:'';
      return head(ACCOUNT.holder,'Account overview')+mobHome()+active+
      `<div class="stats dsk">
        <div class="stat"><span>Total balance</span><b>${mask(fmt(ACCOUNT.balance))}</b></div>
        <div class="stat"><span>Available balance</span><b>${mask(fmt(available()))}</b></div>
        <div class="stat"><span>Pending balance</span><b>${mask(fmt(ACCOUNT.pending))}</b></div>
        <div class="stat"><span>Account status</span><b style="font-size:1.25rem;padding-top:8px"><span class="badge b-done">${ACCOUNT.status}</span></b></div></div>
      <div class="grid ov"><section class="dsk"><h2 class="s">Digital wallet</h2>${walletCard()}</section>
      <section><div class="actions" style="justify-content:space-between;margin-bottom:14px"><h2 class="s" style="margin:0">Notifications${unread?` <span class="count">${unread}</span>`:''}</h2>${unread?'<button class="link-s" data-act="readall">Mark all read</button>':''}</div>
        <div class="chips">${cats.map(([k,l])=>`<button class="chip" aria-pressed="${S.nf===k}" data-nf="${k}">${l}</button>`).join('')}</div>
        ${shown.length?`<div class="list">${shown.map(n=>`<div class="row note ${n.read?'':'unread'}"><div><div class="t">${esc(n.title)}</div><div class="m">${esc(n.body)}</div><div class="m">${n.time}</div></div></div>`).join('')}</div>`:emptyBox('No notifications','Account alerts, security notices and withdrawal updates will appear here.')}</section></div>
      <section class="act"><h2 class="s">Account activity</h2>${recentHtml()}</section>`;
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
        history:()=>ACCOUNT.transactions.length?`<div class="list">${ACCOUNT.transactions.map(x=>`<div class="row"><div style="min-width:0"><div class="t">${esc(x.description)}</div><div class="m">${esc(x.ref)} · ${new Date(x.at).toLocaleString([], {dateStyle:'medium',timeStyle:'short'})} · ${esc(x.status)}</div></div><div class="a">${mask(fmt(x.amount))}</div></div>`).join('')}</div>`:emptyBox('No transactions yet','Every transaction recorded on this account will appear here with its own reference number.'),
        withdrawals:wdView,
        statements:()=>`<div class="card"><h3>Account statements</h3>${ACCOUNT.transactions.length?'<p>Download a statement of every transaction recorded on this account.</p><button class="btn" data-act="statement" style="margin-top:8px">Download statement (CSV)</button>':'<p>No statements are available. A statement is issued for a period that contains genuine transactions, and your history is currently empty.</p><button class="btn" disabled style="margin-top:8px">Download statement</button>'}</div>`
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
      const link=A.link?`<div class="card conf"><h3>Invitation created</h3><p>${A.link.emailed?'An email was sent to '+esc(A.link.email)+'.':(A.link.mail==='failed'?'The email could not be sent, so share this link with '+esc(A.link.email)+' privately.':'Email delivery is not configured, so share this link with '+esc(A.link.email)+' privately.')} The link works once, is shown only now, and expires ${d(A.link.expires_at)}.</p><div class="linkbox"><input id="invlink" readonly value="${esc(A.link.link)}"><button class="ghost" data-adm="copy">Copy</button></div></div>`:'';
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
      ${admWd()}<section><h2 class="s">Invitations</h2><div class="list">${A.invites.map(i=>`<div class="row"><div style="min-width:0"><div class="t">${esc(i.email)}</div><div class="m">${esc(A.roles[i.role]?A.roles[i.role].label:i.role)} \u00b7 ${i.status==='accepted'?'Accepted '+d(i.accepted_at):'Expires '+d(i.expires_at)}</div></div><div class="actions">${st(i.status)}${i.status==='pending'?`<button class="ghost" data-adm="revoke:${i.id}">Revoke</button>`:''}</div></div>`).join('')||'<div class="empty"><b>No invitations yet</b>Invitations you create will be listed here.</div>'}</div></section>`;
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
      return head('Profile','Your information, preferences and help.',false)+tabs('profile',[['personal','Personal'],['preferences','Preferences'],['help','Help and support'],['docs','Documentation']])+body+logoutMob;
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
    const fees=ACCOUNT.charges||[];
    const doc=(k,t)=>{const x=S.docs&&S.docs[k];return `<details class="faq card"><summary><b>${t}</b>${x?` <span class="muted">· Updated ${esc(x.updated)}</span>`:''}</summary>${x?x.sections.map(s=>`<h3 style="margin:18px 0 6px;font-size:1.1rem">${esc(s.h)}</h3>${s.p.map(p=>`<p>${esc(p)}</p>`).join('')}`).join('')+`<p style="margin-top:16px"><a class="link-s" href="/${k}" target="_blank" rel="noopener">Open as a page</a></p>`:'<p>This document could not be loaded.</p>'}</details>`};
    return `<div class="card"><h3>Fee information</h3>${fees.length?`<div class="list" style="margin-bottom:14px">${fees.map(f=>`<div class="row"><div><div class="t">${esc(f.name)}</div><div class="m">${esc(f.purpose||'')}</div><div class="m">Authorised payment channel: ${esc(f.channel||'')}</div></div><div class="a">${esc(f.amount)}</div></div>`).join('')}</div>`:'<p>No fees are recorded against this account, so none apply.</p>'}<p>No payment is needed to complete verification, and ITHQEN will never ask you to pay a person or account that isn’t listed here. If anyone does, treat it as suspicious and contact us.</p></div>`+doc('privacy','Privacy policy')+doc('terms','Terms of service');
  }

  /* ---------- Withdrawal workflow (requests are saved on the server) ---------- */
  const REQS=[['id','Government-issued photo ID','Passport, driver’s licence or national ID card, with all four corners visible.'],
    ['addr','Proof of address','A utility bill or bank statement dated within the last three months.'],
    ['own','Proof of destination ownership','A statement or screenshot showing your name and the receiving account.']];
  const curW=()=>S.wd.find(w=>w.status==='open');
  const wbadge=w=>w.status==='rejected'?'<span class="badge b-susp">Not approved</span>':w.status==='cancelled'?'<span class="badge b-cancel">Cancelled</span>':badge(w.status==='completed'?3:w.stage);
  const steps=i=>`<ol class="steps">${['Amount','Destination','Verification','Status'].map((t,n)=>`<li class="${n<=i?'on':''}">${t}</li>`).join('')}</ol>`;
  const getWd=()=>can('withdrawals:request')?api('/api/withdrawals').then(d=>{S.wd=d}).catch(()=>{}):Promise.resolve();
  const getNotes=()=>api('/api/notifications').then(d=>{S.notes=d.map(n=>Object.assign(n,{time:new Date(n.at).toLocaleString([], {dateStyle:'medium',timeStyle:'short'})}))}).catch(()=>{});
  const getAcct=()=>api('/api/account').then(a=>{ACCOUNT=a}).catch(()=>{});
  const refreshData=()=>Promise.all([getAcct(),getNotes(),getWd()]);
  const chargesCard=()=>{const f=ACCOUNT.charges||[];return `<div class="card"><h3>Processing charges</h3>${f.length?`<div class="list" style="margin-bottom:12px">${f.map(x=>`<div class="row"><div><div class="t">${esc(x.name)}</div><div class="m">${esc(x.purpose||'')}</div><div class="m">Authorised payment channel: ${esc(x.channel||'')}</div></div><div class="a">${esc(x.amount)}</div></div>`).join('')}</div>`:'<p>No processing charge applies to this withdrawal request.</p>'}<p>No payment is required to complete verification, and ITHQEN will never ask you to pay through a channel that isn’t listed on this page.</p></div>`};
  function wdView(){
    const w=curW();
    if(w) return w.stage===0?verifyHtml(w):trackHtml(w);
    if(S.draft) return steps(1)+destForm();
    if(S.wdnew) return steps(0)+amountForm();
    const past=S.wd.filter(x=>x.status!=='open');
    return `<div class="actions" style="justify-content:space-between;margin-bottom:16px"><h2 class="s" style="margin:0">Withdrawal requests</h2>${can('withdrawals:request')?'<button class="btn solid" data-act="new" style="min-height:44px">New withdrawal</button>':''}</div>`+
      (past.length?`<div class="list">${past.map(x=>`<div class="row"><div><div class="t">${mask(fmt(x.amount))}</div><div class="m">${esc(x.ref)} · ${esc(x.bank)} ending ${esc(x.last4)}${x.note?' · '+esc(x.note):''}</div></div>${wbadge(x)}</div>`).join('')}</div>`:emptyBox('No withdrawal requests','Your requests and their status will be listed here.'));
  }
  const amountForm=()=>`<form class="form" id="wform" novalidate><label for="amt">Amount to withdraw (${ACCOUNT.currency})</label>
      <div class="field"><span>$</span><input id="amt" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${esc(S.amt)}"></div>
      <p class="err" role="alert">${S.err}</p><p class="hint">Available to withdraw: ${mask(fmt(available()))}</p>
      <div class="actions"><button class="btn solid" type="submit">Continue</button><button class="ghost" type="button" data-act="exit">Cancel</button></div></form>`;
  const destForm=()=>{const d=S.draft.dest;return `<form class="form" id="dform" novalidate>
      <p class="hint">Withdrawing <b>${fmt(S.draft.amount)}</b>. Enter the account that will receive the funds.</p>
      <label for="d_bank">Bank name</label><input id="d_bank" value="${esc(d.bank||'')}">
      <label for="d_name">Account holder name</label><input id="d_name" value="${esc(d.name||'')}" placeholder="Must match ${esc(ACCOUNT.holder)}">
      <label for="d_acct">Account number or IBAN</label><input id="d_acct" value="${esc(d.acct||'')}" autocomplete="off">
      <label for="d_swift">SWIFT/BIC code (optional)</label><input id="d_swift" value="${esc(d.swift||'')}">
      <label for="d_country">Country of the bank</label><input id="d_country" value="${esc(d.country||'')}">
      <p class="err" role="alert">${S.err}</p><div class="actions"><button class="btn solid" type="submit">Continue to verification</button><button class="ghost" type="button" data-act="back-amt">Back</button></div></form>`};
  const destText=w=>`${esc(w.bank)}, ${esc(w.country)}, ending ${esc(w.last4)}`;
  function verifyHtml(w){
    const ready=REQS.every(q=>w.docs.includes(q[0]));
    return steps(2)+`<div class="card"><div class="actions" style="justify-content:space-between;margin-bottom:12px"><h3 style="margin:0">Request status</h3>${badge(0)}</div>
      ${dl([['Reference',esc(w.ref)],['Amount',fmt(w.amount)],['Destination',destText(w)],['Next required action','Upload the three documents below, then submit for review.']])}</div>
      <div class="card"><h3>Why verification is required</h3><p>Before a withdrawal can be processed, we confirm that the person requesting it is the account holder and that the destination belongs to them. This protects your funds from unauthorised withdrawals.</p><p>Your balance is not changed until the withdrawal is completed.</p></div>
      <div class="card"><h3>Verification requirements</h3>${REQS.map(q=>`<div class="req"><div><div class="t">${q[1]} ${w.docs.includes(q[0])?'<span class="badge b-done" style="margin-left:6px">Uploaded</span>':''}${S.up===q[0]?'<span class="muted"> Uploading…</span>':''}</div><div class="m">${q[2]}</div></div><input class="file" type="file" accept="image/png,image/jpeg,application/pdf" data-f="${q[0]}" aria-label="${w.docs.includes(q[0])?'Replace':'Upload'} ${q[1]}"></div>`).join('')}
      <p class="hint" style="margin:14px 0 0">PDF, PNG or JPEG, up to 4 MB each. Files are encrypted when stored and visible only to administrators.</p>
      <p class="err" role="alert">${S.err}</p>
      <div class="actions"><button class="btn solid" data-act="submitv" ${ready?'':'disabled'}>Submit for review</button><button class="ghost" data-act="cancel">Cancel request</button></div></div>${chargesCard()}`;
  }
  function trackHtml(w){
    const nextA=['Upload your documents.','No action needed. This page updates when the review finishes.','No action needed. Funds are being released.','No action needed.'][w.stage];
    return steps(3)+`<div class="card conf"><h3>Request submitted</h3><p>Your withdrawal request has been received and is under review. Keep this reference for any enquiry.</p>
      ${dl([['Reference',`<b>${esc(w.ref)}</b>`],['Amount',fmt(w.amount)],['Destination',destText(w)],['Status',wbadge(w)],['Next required action',nextA]])}</div>
      <div class="card"><h3>Progress</h3><ol class="tl">${STAGES.map((s,i)=>`<li class="${i<w.stage?'done':i===w.stage?'cur':''}"><b>${s}</b><span>${TLD[i]}</span></li>`).join('')}</ol></div>${chargesCard()}
      ${w.stage<2?'<div class="actions"><button class="ghost" data-act="cancel">Cancel request</button></div>':''}`;
  }
  const wdOpen=()=>{if(!can('withdrawals:request'))return;S.view='transactions';S.tabs.transactions='withdrawals';if(!curW()&&!S.draft)S.wdnew=true;S.err='';S.amt='';render();getWd().then(()=>{if(S.view==='transactions'&&!document.querySelector('#view form input:focus'))render()})};
  function statement(){
    const rows=[['Reference','Date','Description','Amount ('+ACCOUNT.currency+')','Status']].concat(ACCOUNT.transactions.map(x=>[x.ref,new Date(x.at).toISOString(),x.description,x.amount.toFixed(2),x.status]));
    const csv=[['Account holder',ACCOUNT.holder],['Generated',new Date().toISOString()],['Closing balance',ACCOUNT.balance.toFixed(2)],[]].concat(rows).map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='ithqen-statement.csv';document.body.appendChild(a);a.click();a.remove();
  }
  /* ---------- Notification bell ---------- */
  const visibleNotes=()=>S.notes.filter(n=>S.prefs['n_'+n.cat]);
  function bellHtml(){
    const list=visibleNotes(), unread=list.filter(n=>!n.read).length;
    return `<button class="bell" id="bell" aria-label="Notifications${unread?', '+unread+' unread':''}" aria-haspopup="true" aria-expanded="${!!S.bell}"><svg viewBox="0 0 24 24"><path d="M6 17h12l-1.5-2V11a4.5 4.5 0 00-9 0v4zM10 20a2 2 0 004 0"/></svg>${unread?`<span class="dotc">${unread>9?'9+':unread}</span>`:''}</button>`+
      (S.bell?`<div class="npanel" role="dialog" aria-label="Notifications"><div class="nphead"><b>Notifications</b>${unread?'<button class="link-s" data-act="readall">Mark all read</button>':''}</div>${list.length?list.slice(0,8).map(n=>`<button class="nitem ${n.read?'':'unread'}" data-nid="${n.id}"><span class="t">${esc(n.title)}</span><span class="m">${esc(n.body)}</span><span class="m">${n.time}</span></button>`).join(''):'<div class="empty">You have no notifications.</div>'}<button class="nfoot" data-act="allnotes">View all</button></div>`:'');
  }
  const refreshBell=()=>{const w=$('bellwrap');if(w)w.innerHTML=bellHtml()};
  /* ---------- Administrator: withdrawal review ---------- */
  function admWd(){
    const A=S.adm, d=ms=>new Date(ms).toLocaleString([], {dateStyle:'medium',timeStyle:'short'}), x=A.detail;
    const det=x?`<div class="card conf"><div class="actions" style="justify-content:space-between"><h3 style="margin:0">${esc(x.ref)}</h3>${wbadge(x)}</div>
      ${dl([['Requested by',esc(x.email)],['Amount',fmt(x.amount)],['Bank',esc(x.dest.bank)],['Account holder',esc(x.dest.name)],['Account number / IBAN',esc(x.dest.acct)],['SWIFT/BIC',x.dest.swift?esc(x.dest.swift):'\u2014'],['Country',esc(x.dest.country)],['Submitted',d(x.created_at)]])}
      <h3 style="margin:18px 0 8px">Verification documents</h3>${x.documents.length?`<div class="list">${x.documents.map(f=>`<div class="row"><div><div class="t">${{id:'Photo ID',addr:'Proof of address',own:'Destination ownership'}[f.kind]||esc(f.kind)}</div><div class="m">${esc(f.filename)} · ${Math.round(f.size/1024)} KB</div></div><a class="ghost" href="/api/admin/withdrawals/${x.id}/documents/${f.id}" target="_blank" rel="noopener">Open</a></div>`).join('')}</div>`:'<p class="muted">No documents uploaded.</p>'}
      ${x.status==='open'&&x.stage>=1?`<div style="margin-top:18px"><label for="rnote">Reason (required to reject)</label><input id="rnote" autocomplete="off">
        <div class="actions">${x.stage===1?`<button class="btn solid" data-adm="wdact:${x.id}:approve">Approve verification</button>`:''}${x.stage===2?`<button class="btn solid" data-adm="wdact:${x.id}:complete">Mark completed</button>`:''}<button class="ghost danger" data-adm="wdact:${x.id}:reject">Reject</button><button class="ghost" data-adm="wdclose">Close</button></div>
        ${x.stage===2?'<p class="hint" style="margin-top:12px">Only mark completed after you have actually sent the funds. This lowers the account balance and records a transaction.</p>':''}</div>`:`<div class="actions" style="margin-top:14px"><button class="ghost" data-adm="wdclose">Close</button></div>`}</div>`:'';
    return `<section style="margin-bottom:32px"><h2 class="s">Withdrawal requests</h2>${det}<div class="list">${(A.wds||[]).map(w=>`<div class="row"><div style="min-width:0"><div class="t">${esc(w.ref)} · ${fmt(w.amount)}</div><div class="m">${esc(w.email)} · ${d(w.created_at)}</div></div><div class="actions">${wbadge(w)}<button class="ghost" data-adm="wdreview:${w.id}">Review</button></div></div>`).join('')||'<div class="empty"><b>No withdrawal requests</b>Requests from customers will appear here.</div>'}</div></section>`;
  }

  /* ---------- Rendering ---------- */
  const navHtml=()=>Object.keys(labels).filter(k=>k!=='access'||can('access:manage')).map(k=>`<button class="nav" data-v="${k}"${S.view===k?' aria-current="page"':''}><svg viewBox="0 0 24 24">${icons[k]}</svg>${labels[k]}</button>`).join('');
  function render(){
    $('view').innerHTML='<div class="view">'+views[S.view]()+'</div>';
    $('nav').innerHTML=navHtml(); $('mob').innerHTML=navHtml();
    S.msg=''; window.scrollTo(0,0);
  }
    const go=(v,t)=>{S.view=v;if(t)S.tabs[v]=t;S.err='';S.msg='';render();if(v==='security')loadSec();if(v==='access')loadAdm();refreshData().then(()=>{if(S.view===v&&!document.querySelector('#view form input:focus'))render()})};


  async function api(url,method,body){
    const r=await fetch(url,{method:method||'GET',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'ithqen'},body:body?JSON.stringify(body):undefined});
    let d={};try{d=await r.json()}catch(e){}
    if(r.status===401){location.href='/login?expired=1';throw new Error('Signed out')}
    if(!r.ok)throw new Error(d.error||'Something went wrong.');return d}
  const loadSec=()=>api('/api/me/security').then(d=>{S.sec=d;if(S.view==='security')render()}).catch(()=>{});
  const loadAdm=()=>Promise.all([api('/api/admin/users'),api('/api/admin/invitations'),api('/api/admin/withdrawals')]).then(([u,i,w])=>{
    Object.assign(S.adm,{users:u.users,roles:u.roles,me:u.me,invites:i,wds:w});if(S.view==='access')render()}).catch(x=>{S.adm.msg=x.message;if(S.view==='access')render()});
  function admAct(s){
    const [a,id,xa]=s.split(':'),A=S.adm;
    if(a==='wdreview'){api('/api/admin/withdrawals/'+id).then(d=>{A.detail=d;render()}).catch(e=>{A.msg=e.message;render()});return}
    if(a==='wdclose'){A.detail=null;return render()}
    if(a==='wdact'){if(xa==='complete'&&!confirm('Mark this withdrawal as completed? Only do this after you have sent the funds. The account balance will be reduced.'))return;
      const note=($('rnote')||{}).value||'';A.msg='';api('/api/admin/withdrawals/'+id+'/action','POST',{action:xa,note}).then(()=>{A.detail=null;return Promise.all([loadAdm(),refreshData()])}).catch(e=>{A.msg=e.message;render()});return}
    if(a==='copy'){const i=$('invlink');i.select();(navigator.clipboard?navigator.clipboard.writeText(i.value):Promise.resolve()).catch(()=>{});return}
    if(a==='remove'&&A.confirm!==Number(id)){A.confirm=Number(id);return render()}
    A.confirm=null;A.msg='';
    const url={revoke:`/api/admin/invitations/${id}/revoke`,suspend:`/api/admin/users/${id}/suspend`,reactivate:`/api/admin/users/${id}/reactivate`,remove:`/api/admin/users/${id}/remove`}[a];
    api(url,'POST',{}).catch(x=>{A.msg=x.message}).then(loadAdm)}
  async function boot(){
    try{ME=await api('/api/me');ACCOUNT=await api('/api/account')}catch(e){return}
    fresh();S.profile.email=ME.email;S.hide=S.prefs.hide;
    await Promise.all([getNotes(),getWd(),Promise.all([api('/api/documents/privacy'),api('/api/documents/terms')]).then(([p,t])=>{S.docs={privacy:p,terms:t}}).catch(()=>{})]);
    render();
    setInterval(()=>{getNotes().then(refreshBell);getAcct()},60000);
  }
  boot();

  document.addEventListener('click',e=>{
    const t=e.target,c=s=>t.closest(s);
    if(S.bell&&!c('#bellwrap')){S.bell=false;refreshBell()}
    if(c('#bell')){S.bell=!S.bell;refreshBell();return}
    let nn=c('[data-nid]');if(nn){const id=Number(nn.dataset.nid),it=S.notes.find(x=>x.id===id);if(it&&!it.read){it.read=true;api('/api/notifications/read','POST',{id}).catch(()=>{});refreshBell()}return}
    if(c('[data-out]')){api('/api/logout','POST',{}).catch(()=>{}).then(()=>{location.href='/'});return}
    let n;
    if(n=c('[data-go]')){const[v,k]=n.dataset.go.split(':');go(v,k);return}
    if(n=c('[data-v]')){go(n.dataset.v);return}
    if(n=c('[data-adm]')){admAct(n.dataset.adm);return}
    if(n=c('[data-tab]')){const[v,k]=n.dataset.tab.split(':');S.tabs[v]=k;S.err='';render();return}
    if(n=c('[data-nf]')){S.nf=n.dataset.nf;render();return}
    if(n=c('[data-pref]')){const k=n.dataset.pref;S.prefs[k]=!S.prefs[k];if(k==='hide')S.hide=S.prefs.hide;render();return}
    if(c('[data-hide]')){S.hide=!S.hide;render();return}
    if(!(n=c('[data-act]')))return;
    const a=n.dataset.act;
    if(a==='wdgo')return wdOpen();
    if(a==='new'){S.wdnew=true;S.err='';S.amt='';return render()}
    if(a==='exit'){S.wdnew=false;S.draft=null;S.err='';return render()}
    if(a==='back-amt'){S.amt=String(S.draft.amount);S.draft=null;S.wdnew=true;S.err='';return render()}
    if(a==='statement')return statement();
    if(a==='revoke-others'){api('/api/me/sessions/revoke-others','POST',{}).then(loadSec);return}
    if(a==='readall'){api('/api/notifications/read','POST',{}).then(getNotes).then(()=>{refreshBell();if(S.view==='overview')render()});return}
    if(a==='allnotes'){S.bell=false;go('overview');return}
    if(a==='submitv'||a==='cancel'){const w=curW();if(!w)return;S.err='';
      api('/api/withdrawals/'+w.id+(a==='cancel'?'/cancel':'/submit'),'POST',{}).then(()=>Promise.all([getWd(),getNotes(),getAcct()])).catch(x=>{S.err=x.message}).then(render);return}
  });
  document.addEventListener('change',e=>{
    const f=e.target.dataset&&e.target.dataset.f; if(!f)return;
    const file=e.target.files[0], w=curW(); if(!file||!w)return;
    if(file.size>4*1024*1024){S.err='Files can be up to 4 MB.';return render()}
    const rd=new FileReader();
    rd.onload=()=>{S.err='';S.up=f;render();api('/api/withdrawals/'+w.id+'/documents','POST',{kind:f,name:file.name,data:String(rd.result).split(',')[1]}).then(getWd).catch(x=>{S.err=x.message}).then(()=>{S.up=null;render()})};
    rd.readAsDataURL(file);
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.bell){S.bell=false;refreshBell()}});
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
      S.draft={amount:parseFloat(raw),dest:{}};S.wdnew=false;S.err='';return render();
    }
    if(id==='dform'){
      const d={bank:v('d_bank'),name:v('d_name'),acct:v('d_acct'),swift:v('d_swift'),country:v('d_country')};S.draft.dest=d;let m='',f='d_bank';
      if(!d.bank)m='Enter the name of the receiving bank.';
      else if(!d.name){m='Enter the account holder name.';f='d_name'}
      else if(d.name.toLowerCase().replace(/\s+/g,' ')!==ACCOUNT.holder.toLowerCase()){m='The account holder name must match the name on your ITHQEN account: '+ACCOUNT.holder+'.';f='d_name'}
      else if(!/^[A-Za-z0-9 -]{6,34}$/.test(d.acct)){m='Enter a valid account number or IBAN (6 to 34 letters and numbers).';f='d_acct'}
      else if(d.swift&&!/^[A-Za-z]{6}[A-Za-z0-9]{2}([A-Za-z0-9]{3})?$/.test(d.swift)){m='A SWIFT/BIC code has 8 or 11 characters.';f='d_swift'}
      else if(!d.country){m='Enter the country of the bank.';f='d_country'}
      S.err=m; if(m)return render2(f);
      api('/api/withdrawals','POST',{amount:S.draft.amount,dest:d}).then(()=>{S.draft=null;S.err='';return Promise.all([getWd(),getNotes()])}).then(render).catch(x=>{S.err=x.message;render2('d_bank')});return;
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
