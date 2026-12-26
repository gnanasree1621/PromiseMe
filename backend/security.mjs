import {randomBytes,scrypt as scryptCallback,timingSafeEqual,createHash} from "node:crypto";
import {promisify} from "node:util";
const scrypt=promisify(scryptCallback);
export const tokenHash=t=>createHash("sha256").update(t).digest("hex");
export const newToken=()=>randomBytes(32).toString("base64url");
export async function hashPassword(password){const salt=randomBytes(16).toString("hex"),key=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});return salt+":"+key.toString("hex")}
export async function verifyPassword(password,record){try{const [salt,hash]=record.split(":");const key=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}),expected=Buffer.from(hash,"hex");return expected.length===key.length&&timingSafeEqual(key,expected)}catch{return false}}
export const validEmail=v=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const emailKey=v=>typeof v==="string"?v.trim().toLowerCase():"";
export const validPassword=v=>typeof v==="string"&&v.length>=12&&v.length<=128;
export const parseSession=(header="")=>{const match=header.match(/(?:^|;\s*)pm_session=([A-Za-z0-9_-]{43})(?:;|$)/);return match?.[1]??null}
