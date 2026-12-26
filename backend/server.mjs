import express from "express";
import {MongoClient,ObjectId} from "mongodb";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {initial} from "../shared/model.ts";
import {aiAvailable} from "./coach.mjs";
import {mutate,safeProfile,ActionError} from "./actions.mjs";
import {emailKey,validEmail,validPassword,hashPassword,verifyPassword,tokenHash,newToken,parseSession} from "./security.mjs";

const production=process.env.NODE_ENV==="production";
if(!process.env.MONGODB_URI){console.error("Set MONGODB_URI in your .env before starting PromiseMe.");process.exit(1)}
if(production&&(!process.env.APP_ORIGIN||!/^https:\/\/[^/]+$/.test(process.env.APP_ORIGIN))){console.error("Set APP_ORIGIN to your exact HTTPS origin in production (without trailing slash).");process.exit(1)}
const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await client.connect();await client.db(process.env.MONGODB_DB||"promiseme").command({ping:1})}catch{console.error("Could not connect to MongoDB. Check the URI, Atlas network access and database user.");await client.close();process.exit(1)}
const db=client.db(process.env.MONGODB_DB||"promiseme"),users=db.collection("users"),profiles=db.collection("profiles"),sessions=db.collection("sessions"),attempts=db.collection("auth_attempts");
await Promise.all([users.createIndex({email:1},{unique:true}),sessions.createIndex({expiresAt:1},{expireAfterSeconds:0}),attempts.createIndex({expiresAt:1},{expireAfterSeconds:0})]);
const app=express(),port=Number(process.env.PORT||4000);
if(production)app.set("trust proxy",1);
app.disable("x-powered-by");
app.use((req,res,next)=>{res.set({"X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Permissions-Policy":"camera=(), microphone=(), geolocation=()"});if(production)res.set("Strict-Transport-Security","max-age=31536000; includeSubDomains");next()});
app.use("/api",express.json({limit:"32kb"}),(req,res,next)=>{res.set("Cache-Control","private, no-store");if(!["GET","HEAD","OPTIONS"].includes(req.method)){const origin=process.env.APP_ORIGIN||`${req.protocol}://${req.get("host")}`;if(req.get("origin")!==origin)return res.status(403).json({error:"Invalid request origin."});if(!req.is("application/json"))return res.status(415).json({error:"JSON required."})}next()});
const cookieOptions={httpOnly:true,secure:production,sameSite:"strict",path:"/"};
const cookieAge=30*24*60*60*1000;
function requireAuth(req,res,next){(async()=>{const token=parseSession(req.get("cookie"));if(!token)return res.status(401).json({error:"Sign in required."});const session=await sessions.findOne({_id:tokenHash(token),expiresAt:{$gt:new Date()}});if(!session)return res.status(401).json({error:"Sign in required."});const user=await users.findOne({_id:session.userId},{projection:{name:1,email:1}});if(!user)return res.status(401).json({error:"Sign in required."});req.user=user;req.sessionId=session._id;next()})().catch(next)}
async function createSession(req,res,user){const old=parseSession(req.get("cookie"));if(old)await sessions.deleteOne({_id:tokenHash(old)});const token=newToken();await sessions.insertOne({_id:tokenHash(token),userId:user._id,expiresAt:new Date(Date.now()+cookieAge)});res.cookie("pm_session",token,{...cookieOptions,maxAge:cookieAge});return res.json({name:user.name,email:user.email})}
async function rateLimit(req,res,next){try{const bucket=Math.floor(Date.now()/900000),email=emailKey(req.body?.email),keys=[tokenHash("ip:"+req.ip+":"+bucket),tokenHash("email:"+email+":"+bucket)];for(const [i,key] of keys.entries()){const row=await attempts.findOneAndUpdate({_id:key},{$inc:{count:1},$setOnInsert:{expiresAt:new Date((bucket+2)*900000)}},{upsert:true,returnDocument:"after"});if(row.count>(i===0?50:10))return res.status(429).json({error:"Too many attempts. Wait 15 minutes and try again."})}next()}catch(e){next(e)}}
app.get("/api/health",async(req,res)=>{await db.command({ping:1});res.json({status:"ok"})});
app.get("/api/auth/me",requireAuth,(req,res)=>res.json({name:req.user.name,email:req.user.email}));
app.post("/api/auth/register",rateLimit,async(req,res)=>{const {name,password}=req.body??{},email=emailKey(req.body?.email);if(typeof name!=="string"||!name.trim()||name.trim().length>60||!validEmail(email)||!validPassword(password))return res.status(400).json({error:"Enter a valid name, email and password with 12–128 characters."});const user={_id:new ObjectId(),name:name.trim(),email,passwordHash:await hashPassword(password),createdAt:new Date()};try{await users.insertOne(user)}catch(e){if(e.code===11000)return res.status(409).json({error:"This email is already registered. Please sign in."});throw e}await profiles.insertOne({_id:user._id,state:initial(),version:0});return createSession(req,res,user)});
const dummy=await hashPassword(newToken());
app.post("/api/auth/login",rateLimit,async(req,res)=>{const email=emailKey(req.body?.email),password=req.body?.password;if(!validEmail(email)||typeof password!=="string"||password.length>128)return res.status(400).json({error:"Enter a valid email and password."});const user=await users.findOne({email});const verified=await verifyPassword(password,user?.passwordHash??dummy);if(!user||!verified)return res.status(401).json({error:"Invalid email or password."});return createSession(req,res,user)});
app.post("/api/auth/logout",requireAuth,async(req,res)=>{await sessions.deleteOne({_id:req.sessionId});res.clearCookie("pm_session",cookieOptions);res.json({ok:true})});
async function profile(user){return await profiles.findOneAndUpdate({_id:user._id},{$setOnInsert:{state:initial(),version:0}},{upsert:true,returnDocument:"after"})}
function view(state,user,warning){return {...safeProfile(state),name:user.name,aiAvailable:aiAvailable(),...(warning?{warning}:{})}}
app.get("/api/data",requireAuth,async(req,res)=>{const p=await profile(req.user);res.json(view(p.state,req.user))});
app.post("/api/data",requireAuth,async(req,res)=>{const p=await profile(req.user);const {state,warning}=await mutate(p.state,req.body);const result=await profiles.updateOne({_id:req.user._id,version:p.version},{$set:{state},$inc:{version:1}});if(result.modifiedCount!==1)return res.status(409).json({error:"Your data changed in another tab. Refresh and try again."});res.json(view(state,req.user,warning))});
app.use("/api",(req,res)=>res.status(404).json({error:"API endpoint not found."}));
const dist=fileURLToPath(new URL("../dist",import.meta.url));
app.use(express.static(dist,{index:false}));
app.get(/.*/,(req,res)=>res.sendFile(path.join(dist,"index.html"),err=>{if(err)res.status(503).send("Frontend not built. Run npm run build or open http://localhost:5173 during development.")}));
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);if(err instanceof ActionError)return res.status(err.status).json({error:err.message});if(err.type==="entity.too.large")return res.status(413).json({error:"Request too large."});if(err instanceof SyntaxError&&err.status===400)return res.status(400).json({error:"Invalid JSON."});console.error("Request failed:",err.name||"Error");res.status(500).json({error:"Server error. Please try again."})});
const server=app.listen(port,"0.0.0.0",()=>console.log(`PromiseMe API ready on port ${port}`));
for(const sig of ["SIGINT","SIGTERM"])process.on(sig,()=>server.close(async()=>{await client.close();process.exit(0)}));
