const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
let token=localStorage.getItem('token'),user=JSON.parse(localStorage.getItem('user')||'null'),mode='computer',G=null,socket=null,authMode='login',QS=[];
const P={easy:.2,medium:.3,hard:.4};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(url,method='GET',body){const r=await fetch(url,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
 const d=await r.json().catch(()=>({}));if(!r.ok){if(r.status===401&&token)logout();throw new Error(d.error||'Request failed')}return d}
function show(v){$$('.view').forEach(e=>e.hidden=e.id!=='v-'+v);if(v==='board')loadBoard();if(v==='dash')loadDash();if(v==='admin')loadAdmin()}
function renderNav(){$('#nav').innerHTML='<a data-v="home">Play</a><a data-v="board">Leaderboard</a>'+(user?'<a data-v="dash">Dashboard</a>':'')+(user&&user.role==='admin'?'<a data-v="admin">Admin</a>':'')+(user?`<a id="out">Log out (${esc(user.name)})</a>`:'<a data-v="auth">Log in</a>');$('#guestRow').hidden=!!user}
function logout(){token=null;user=null;localStorage.removeItem('token');localStorage.removeItem('user');leaveGame();renderNav();show('auth')}
function leaveGame(){if(G&&G.timer)clearInterval(G.timer);if(socket){socket.disconnect();socket=null}G=null;$('#result').hidden=true;$('#wait').hidden=true}
$('#nav').onclick=e=>{const a=e.target.closest('a');if(!a)return;if(a.id==='out')return logout();leaveGame();show(a.dataset.v)};
$('#quit').onclick=()=>{leaveGame();show('home')};$('#again').onclick=()=>{leaveGame();show('home')};
// ---- menu
$('#modes').onclick=e=>{const b=e.target.closest('button');if(!b)return;mode=b.dataset.m;$$('#modes button').forEach(x=>x.classList.toggle('on',x===b));$('#p2Row').hidden=mode!=='local';$('#onlineRow').hidden=mode!=='online';$('#startBtn').hidden=mode==='online';$('#homeMsg').textContent=''};
const myName=()=>user?user.name:($('#pname').value.trim()||'Guest');
$('#startBtn').onclick=async()=>{const diff=$('#diff').value;$('#homeMsg').textContent='';
 try{const qs=await api(`/api/questions/random?difficulty=${diff}&count=60`);if(!qs.length)throw new Error('No questions available for this level');
  G={mode,diff,names:[myName(),mode==='local'?($('#p2name').value.trim()||'Player 2'):'Computer'],score:[0,0],pos:0,time:60,qt:[15,15],q:['',''],cur:[null,null],inputs:[true,mode==='local'],qs,n:0,over:false};
  nextQ(0);nextQ(1);openGame();G.timer=setInterval(offTick,1000)}catch(e){$('#homeMsg').textContent=e.message}};
function connect(){if(socket)socket.disconnect();socket=io();
 socket.on('start',d=>{G={mode:'online',diff:d.difficulty,names:d.names,me:d.me,score:[0,0],pos:0,time:60,qt:[15,15],q:['',''],inputs:d.me===0?[true,false]:[false,true],over:false};$('#wait').hidden=true;openGame()});
 socket.on('question',d=>{if(G){G.q[G.me]=d.text;render()}});
 socket.on('state',d=>{if(G){Object.assign(G,{pos:d.pos,score:d.scores,time:d.time,qt:d.qt});render()}});
 socket.on('wrong',()=>G&&flash(G.me));
 socket.on('end',d=>{if(!G)return;G.pos=d.pos;G.score=d.scores;render();showResult(d.winner,d.left)});
 socket.on('err',m=>{$('#homeMsg').textContent=m;$('#wait').hidden=true})}
$('#createRoom').onclick=()=>{$('#homeMsg').textContent='';connect();socket.emit('create',{token,name:myName(),difficulty:$('#diff').value},r=>{if(r.error)return $('#homeMsg').textContent=r.error;$('#wait').hidden=false;$('#wait').innerHTML=`Share this room code: <b>${r.code}</b> — waiting for your opponent…`})};
$('#joinRoom').onclick=()=>{$('#homeMsg').textContent='';connect();socket.emit('join',{token,name:myName(),code:$('#joinCode').value},r=>{if(r.error){$('#homeMsg').textContent=r.error;socket.disconnect();socket=null}})};
// ---- game engine (computer + local)
function nextQ(i){const q=G.qs[G.n++%G.qs.length];G.cur[i]=q;G.q[i]=q.text;G.qt[i]=15}
const pull=i=>{G.score[i]++;G.pos+=i?1:-1};
function offTick(){G.time--;G.qt=G.qt.map(x=>x-1);[0,1].forEach(i=>{if(G.qt[i]<=0&&G.inputs[i])nextQ(i)});
 if(G.mode==='computer'&&Math.random()<P[G.diff])pull(1);
 if(Math.abs(G.pos)>=5||G.time<=0)return endOffline();render()}
function offAnswer(i,v){const ok=v.trim()!==''&&Math.abs(Number(v)-G.cur[i].answer)<1e-6;ok?pull(i):flash(i);nextQ(i);if(Math.abs(G.pos)>=5)return endOffline();render()}
function endOffline(){clearInterval(G.timer);const w=G.pos<0?0:G.pos>0?1:-1;render();showResult(w);
 if(user)api('/api/games','POST',{mode:G.mode,difficulty:G.diff,opponent:G.names[1],result:w<0?'draw':w===0?'win':'loss',myScore:G.score[0],oppScore:G.score[1]}).catch(()=>{})}
$$('.panel form').forEach((f,i)=>f.onsubmit=e=>{e.preventDefault();if(!G||G.over)return;const inp=$('input',f),v=inp.value;inp.value='';inp.focus();G.mode==='online'?socket.emit('answer',v):offAnswer(i,v)});
function openGame(){show('game');$('#result').hidden=true;render();const a=$$('.panel')[G.inputs[0]?0:1];$('input',a).focus()}
function flash(i){const p=$$('.panel')[i];p.classList.remove('bad');void p.offsetWidth;p.classList.add('bad')}
function render(){$('#scA').innerHTML=`${esc(G.names[0])}<b>${G.score[0]}</b>`;$('#scB').innerHTML=`${esc(G.names[1])}<b>${G.score[1]}</b>`;$('#timer').textContent=Math.max(0,G.time);$('#knot').style.left=(50+G.pos*9)+'%';
 $$('.panel').forEach((p,i)=>{const on=G.inputs[i];p.classList.toggle('active',on);$('.pn',p).textContent=G.names[i];$('.q',p).textContent=on?G.q[i]:(G.mode==='computer'?'🤖 Pulling…':'Solving…');$('.qt',p).textContent=on?`${Math.max(0,G.qt[i])}s left`:'';$('form',p).hidden=!on})}
function showResult(w,left){G.over=true;clearInterval(G.timer);const on=G.mode==='online';
 $('#resTitle').textContent=w<0?'It’s a draw':on?(w===G.me?'You win!':'You lost this one'):`${G.names[w]} wins!`;
 $('#resText').textContent=`${G.names[0]} ${G.score[0]} – ${G.score[1]} ${G.names[1]}`+(left?'. Your opponent left the game.':'');$('#result').hidden=false}
// ---- auth
function setAuth(m){authMode=m;$('#authTitle').textContent=m==='login'?'Log in':'Create account';$('#unameRow').hidden=m==='login';$('#uname').required=m!=='login';$('#authToggle').textContent=m==='login'?'New here? Create an account':'Have an account? Log in';$('#authMsg').textContent=''}
$('#authToggle').onclick=()=>setAuth(authMode==='login'?'register':'login');
$('#authForm').onsubmit=async e=>{e.preventDefault();try{const b={email:$('#email').value,password:$('#pass').value};if(authMode==='register')b.name=$('#uname').value;
 const r=await api('/api/'+authMode,'POST',b);token=r.token;user=r.user;localStorage.setItem('token',token);localStorage.setItem('user',JSON.stringify(user));$('#authForm').reset();renderNav();show('home')}catch(err){$('#authMsg').textContent=err.message}};
// ---- leaderboard, dashboard
const table=(h,rows)=>`<div class="scroll"><table><thead><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="${h.length}">Nothing here yet — play a game while logged in.</td></tr>`}</tbody></table></div>`;
async function loadBoard(){try{const d=await api('/api/leaderboard');$('#board').innerHTML=table(['#','Player','Wins','Losses','Games'],d.map((u,i)=>`<tr><td>${i+1}</td><td>${esc(u.name)}</td><td>${u.wins}</td><td>${u.losses}</td><td>${u.games}</td></tr>`).join(''))}catch(e){$('#board').textContent=e.message}}
async function loadDash(){try{const {user:u,history}=await api('/api/me');
 $('#dash').innerHTML=`<div class="stats"><div><b>${u.games}</b>Games</div><div><b>${u.wins}</b>Wins</div><div><b>${u.losses}</b>Losses</div><div><b>${u.games?Math.round(u.wins/u.games*100):0}%</b>Win rate</div></div>`+
 table(['Date','Mode','Level','Opponent','Result','Score'],history.map(h=>`<tr><td>${new Date(h.createdAt).toLocaleString()}</td><td>${esc(h.mode)}</td><td>${esc(h.difficulty)}</td><td>${esc(h.opponent)}</td><td class="${h.result}">${h.result}</td><td>${h.myScore}–${h.oppScore}</td></tr>`).join(''))}catch(e){$('#dash').textContent=e.message}}
// ---- admin
async function loadAdmin(){try{QS=await api('/api/admin/questions');$('#qlist').innerHTML=QS.map(q=>`<tr><td>${esc(q.text)}</td><td>${q.answer}</td><td>${q.difficulty}</td><td><button data-e="${q._id}">Edit</button><button data-d="${q._id}">Delete</button></td></tr>`).join('')}catch(e){$('#adminMsg').textContent=e.message}}
function resetQ(){$('#qForm').reset();$('#qid').value='';$('#qsave').textContent='Add question';$('#qcancel').hidden=true}
$('#qcancel').onclick=resetQ;
$('#qForm').onsubmit=async e=>{e.preventDefault();$('#adminMsg').textContent='';const id=$('#qid').value,b={text:$('#qtext').value,answer:$('#qans').value,difficulty:$('#qdiff').value};
 try{await api(id?'/api/admin/questions/'+id:'/api/admin/questions',id?'PUT':'POST',b);resetQ();loadAdmin()}catch(err){$('#adminMsg').textContent=err.message}};
$('#qlist').onclick=async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.e){const q=QS.find(x=>x._id===b.dataset.e);$('#qid').value=q._id;$('#qtext').value=q.text;$('#qans').value=q.answer;$('#qdiff').value=q.difficulty;$('#qsave').textContent='Update question';$('#qcancel').hidden=false;$('#qtext').focus()}
 else if(confirm('Delete this question?')){try{await api('/api/admin/questions/'+b.dataset.d,'DELETE');loadAdmin()}catch(err){$('#adminMsg').textContent=err.message}}};
renderNav();setAuth('login');show('home');
