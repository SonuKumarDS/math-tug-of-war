const express=require('express'),http=require('http'),{Server}=require('socket.io'),mongoose=require('mongoose'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),path=require('path');
const SECRET=process.env.JWT_SECRET||'change-me',PORT=process.env.PORT||3000,URI=process.env.MONGO_URI||'mongodb://127.0.0.1:27017/mathtugofwar';
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.json());app.use(express.static(path.join(__dirname,'public')));
const {Schema}=mongoose,LV=['easy','medium','hard'],ROUND=60,QLIM=15,WIN=5;
const User=mongoose.model('User',new Schema({name:{type:String,required:true,trim:true,maxlength:20},email:{type:String,required:true,unique:true,lowercase:true,trim:true},password:{type:String,required:true},role:{type:String,default:'user'},wins:{type:Number,default:0},losses:{type:Number,default:0},games:{type:Number,default:0}}));
const Question=mongoose.model('Question',new Schema({text:{type:String,required:true,trim:true},answer:{type:Number,required:true},difficulty:{type:String,enum:LV,required:true}}));
const Game=mongoose.model('Game',new Schema({user:{type:Schema.Types.ObjectId,ref:'User',index:true},mode:String,difficulty:String,opponent:String,result:{type:String,enum:['win','loss','draw']},myScore:Number,oppScore:Number},{timestamps:true}));
const wrap=f=>(req,res)=>f(req,res).catch(e=>res.status(['ValidationError','CastError'].includes(e.name)?400:500).json({error:e.message}));
const verify=t=>{try{return jwt.verify(t,SECRET)}catch{return null}};
const auth=(req,res,next)=>{const p=verify((req.headers.authorization||'').slice(7));if(!p)return res.status(401).json({error:'Please log in'});req.uid=p.id;req.role=p.role;next()};
const admin=(req,res,next)=>req.role==='admin'?next():res.status(403).json({error:'Admin only'});
const sign=u=>jwt.sign({id:u._id,role:u.role},SECRET,{expiresIn:'7d'});
const pub=u=>({id:u._id,name:u.name,email:u.email,role:u.role,wins:u.wins,losses:u.losses,games:u.games});
const bad=m=>Object.assign(new Error(m),{name:'ValidationError'});
// ---- auth
app.post('/api/register',wrap(async(req,res)=>{const name=String(req.body.name||'').trim(),email=String(req.body.email||'').trim().toLowerCase(),pw=String(req.body.password||'');
 if(!name||!/^\S+@\S+\.\S+$/.test(email)||pw.length<6)throw bad('Enter a name, a valid email and a password of 6+ characters');
 if(await User.findOne({email}))return res.status(409).json({error:'That email is already registered'});
 const u=await User.create({name,email,password:await bcrypt.hash(pw,10)});res.json({token:sign(u),user:pub(u)})}));
app.post('/api/login',wrap(async(req,res)=>{const u=await User.findOne({email:String(req.body.email||'').trim().toLowerCase()});
 if(!u||!await bcrypt.compare(String(req.body.password||''),u.password))return res.status(401).json({error:'Wrong email or password'});res.json({token:sign(u),user:pub(u)})}));
// ---- questions
const sample=(difficulty,n)=>Question.aggregate([{$match:LV.includes(difficulty)?{difficulty}:{}},{$sample:{size:n}}]);
app.get('/api/questions/random',wrap(async(req,res)=>res.json(await sample(req.query.difficulty,Math.min(Math.max(parseInt(req.query.count)||20,1),100)))));
const clean=b=>{const a=Number(b.answer);if(!String(b.text||'').trim()||String(b.answer??'').trim()===''||!isFinite(a))throw bad('Enter question text and a numeric answer');return{text:String(b.text).trim(),answer:a,difficulty:b.difficulty}};
app.get('/api/admin/questions',auth,admin,wrap(async(q,r)=>r.json(await Question.find().sort({difficulty:1,_id:-1}))));
app.post('/api/admin/questions',auth,admin,wrap(async(q,r)=>r.json(await Question.create(clean(q.body)))));
app.put('/api/admin/questions/:id',auth,admin,wrap(async(q,r)=>{const d=await Question.findByIdAndUpdate(q.params.id,clean(q.body),{new:true,runValidators:true});d?r.json(d):r.status(404).json({error:'Question not found'})}));
app.delete('/api/admin/questions/:id',auth,admin,wrap(async(q,r)=>{const d=await Question.findByIdAndDelete(q.params.id);d?r.json({ok:true}):r.status(404).json({error:'Question not found'})}));
// ---- games, dashboard, leaderboard
async function record(uid,d){const result=['win','loss','draw'].includes(d.result)?d.result:null;if(!uid||!result)return;
 await Game.create({user:uid,mode:String(d.mode).slice(0,10),difficulty:LV.includes(d.difficulty)?d.difficulty:'easy',opponent:String(d.opponent||'').slice(0,20),result,myScore:+d.myScore||0,oppScore:+d.oppScore||0});
 await User.findByIdAndUpdate(uid,{$inc:{games:1,wins:result==='win'?1:0,losses:result==='loss'?1:0}})}
app.post('/api/games',auth,wrap(async(req,res)=>{await record(req.uid,req.body);res.json({ok:true})}));
app.get('/api/me',auth,wrap(async(req,res)=>{const u=await User.findById(req.uid);if(!u)return res.status(401).json({error:'Please log in'});res.json({user:pub(u),history:await Game.find({user:req.uid}).sort({createdAt:-1}).limit(20)})}));
app.get('/api/leaderboard',wrap(async(req,res)=>res.json(await User.find({games:{$gt:0}}).sort({wins:-1,games:1}).limit(10).select('name wins losses games'))));
// ---- seed questions
function genSeed(){const out=[],seen=new Set(),r=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
 const add=(t,a,d)=>{if(!seen.has(t)){seen.add(t);out.push({text:t,answer:a,difficulty:d})}};
 for(let i=0;i<40;i++){let a=r(2,40),b=r(2,40);add(`${a} + ${b}`,a+b,'easy');add(`${a+b} - ${b}`,a,'easy')}
 for(let i=0;i<40;i++){let a=r(2,12),b=r(2,12),c=r(1,20);add(`${a} × ${b}`,a*b,'medium');add(`${a*b} ÷ ${b}`,a,'medium');add(`${a} × ${b} + ${c}`,a*b+c,'medium')}
 for(let i=0;i<40;i++){let a=r(11,25),b=r(11,25),c=r(2,9),p=[10,20,25,50,75][r(0,4)],n=r(1,20)*20;add(`${a} × ${b}`,a*b,'hard');add(`${a}²`,a*a,'hard');add(`${p}% of ${n}`,p*n/100,'hard');add(`(${a} + ${b}) × ${c}`,(a+b)*c,'hard')}
 return out}
// ---- online rooms (server-authoritative)
const rooms={},newCode=()=>{let c;do c=Math.random().toString(36).slice(2,6).toUpperCase().padEnd(4,'X');while(rooms[c]);return c};
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const ask=(room,p)=>{p.q=room.pool[p.qi++%room.pool.length];p.qAt=Date.now();io.to(p.id).emit('question',{text:p.q.text})};
const emitState=room=>io.to(room.code).emit('state',{pos:room.pos,scores:room.players.map(p=>p.score),time:room.time,qt:room.players.map(p=>Math.max(0,QLIM-Math.floor((Date.now()-p.qAt)/1000)))});
function finish(room,w,left){clearInterval(room.timer);delete rooms[room.code];
 io.to(room.code).emit('end',{winner:w,scores:room.players.map(p=>p.score),pos:room.pos,left:!!left});
 room.players.forEach((p,i)=>{const o=room.players[1-i];record(p.userId,{mode:'online',difficulty:room.diff,opponent:o.name,result:w<0?'draw':w===i?'win':'loss',myScore:p.score,oppScore:o.score}).catch(()=>{})});
 io.in(room.code).socketsLeave(room.code)}
function tick(room){room.time--;room.players.forEach(p=>{if(Date.now()-p.qAt>=QLIM*1000)ask(room,p)});emitState(room);if(room.time<=0)finish(room,room.pos<0?0:room.pos>0?1:-1)}
async function begin(room){room.started=true;room.pool=shuffle(await sample(room.diff,60));if(!rooms[room.code])return;
 if(!room.pool.length){io.to(room.code).emit('err','No questions available');delete rooms[room.code];return}
 room.players.forEach((p,i)=>{io.to(p.id).emit('start',{names:room.players.map(x=>x.name),me:i,difficulty:room.diff});ask(room,p)});
 emitState(room);room.timer=setInterval(()=>tick(room),1000)}
io.on('connection',s=>{
 const mk=async d=>{const p=verify(d&&d.token),u=p?await User.findById(p.id).select('name'):null;return{id:s.id,userId:u?u._id:null,name:u?u.name:(String(d&&d.name||'').trim().slice(0,20)||'Guest'),score:0,qi:0,q:null,qAt:Date.now()}};
 s.on('create',async(d,cb)=>{if(typeof cb!=='function')return;try{d=d||{};const c=newCode();rooms[c]={code:c,diff:LV.includes(d.difficulty)?d.difficulty:'easy',players:[await mk(d)],pos:0,time:ROUND,started:false};s.join(c);s.data.room=c;cb({code:c})}catch(e){cb({error:e.message})}});
 s.on('join',async(d,cb)=>{if(typeof cb!=='function')return;try{d=d||{};const room=rooms[String(d.code||'').trim().toUpperCase()];if(!room)return cb({error:'Room not found'});
  const p=await mk(d);if(room.started||room.players.length>1||!rooms[room.code])return cb({error:'Room is full'});
  room.players.push(p);s.join(room.code);s.data.room=room.code;cb({ok:true});begin(room)}catch(e){cb({error:e.message})}});
 s.on('answer',v=>{const room=rooms[s.data.room];if(!room||!room.started)return;const i=room.players.findIndex(p=>p.id===s.id),p=room.players[i];if(!p||!p.q)return;
  if(String(v).trim()!==''&&Math.abs(Number(v)-p.q.answer)<1e-6){p.score++;room.pos+=i===0?-1:1;ask(room,p);emitState(room);if(Math.abs(room.pos)>=WIN)finish(room,room.pos<0?0:1)}
  else{s.emit('wrong');ask(room,p)}});
 s.on('disconnect',()=>{const room=rooms[s.data.room];if(!room)return;if(!room.started){delete rooms[room.code];return}finish(room,1-room.players.findIndex(p=>p.id===s.id),true)});
});
mongoose.connect(URI).then(async()=>{
 if(!await Question.countDocuments())await Question.insertMany(genSeed());
 const ae=(process.env.ADMIN_EMAIL||'admin@mathtug.com').toLowerCase();
 if(!await User.findOne({email:ae}))await User.create({name:'Admin',email:ae,password:await bcrypt.hash(process.env.ADMIN_PASSWORD||'admin123',10),role:'admin'});
 server.listen(PORT,()=>console.log(`Math Tug of War running at http://localhost:${PORT}`))
}).catch(e=>{console.error('Startup failed:',e.message);process.exit(1)});
