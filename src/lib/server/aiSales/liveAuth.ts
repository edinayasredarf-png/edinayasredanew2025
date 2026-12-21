import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { requireSalesAccess } from "@/lib/server/authFromBearer";
import { dbGetUserById, dbLoginUser } from "@/lib/server/timewebAuthDb";

type Session = {id:string; expires:number};
type State = { sessions:Map<string,Session>; attempts:Map<string,{until:number;count:number}> };
// Single production Next process. A restart deliberately signs extensions out.
const runtime = globalThis as typeof globalThis & {liveAuthState?:State};
const {sessions,attempts} = runtime.liveAuthState ??= {
  sessions:new Map<string,Session>(), attempts:new Map<string,{until:number;count:number}>()
};
const digest = (value:string)=>createHash("sha256").update(value).digest("hex");
function deny(status=401):never {
  throw Object.assign(new Error("Access denied"),{status});
}
function profile(row:Awaited<ReturnType<typeof dbGetUserById>>) {
  if (!row) return deny();
  if (!["admin","rop","manager","analyst"].includes(row.role)) return deny(403);
  return {role:row.role,email:row.email,name:row.full_name || row.email};
}
export async function login(email:string,password:string) {
  const now=Date.now();
  for(const [key,v] of attempts) if(v.until<=now) attempts.delete(key);
  for(const [key,v] of sessions) if(v.expires<=now) sessions.delete(key);
  const key=digest(email.trim().toLowerCase());
  const limit=attempts.get(key) ?? {count:0,until:now+300000};
  if(++limit.count>8 || attempts.size>=2000 || sessions.size>=2000) return deny(429);
  attempts.set(key,limit);
  const row=await dbLoginUser(email,password);
  const user=profile(row);
  attempts.delete(key);
  const token=randomBytes(32).toString("base64url");
  sessions.set(digest(token),{id:row.id,expires:now+12*3600000});
  return {token,user};
}
function bearer(req:Request) {
  const token=/^Bearer ([\w-]{43})$/.exec(req.headers.get("authorization") || "")?.[1];
  if (!token) return deny();
  return digest(token);
}
export function logout(req:Request) { sessions.delete(bearer(req)); }
export async function liveAccess(req:Request) {
  if (!req.headers.has("authorization")) {
    const user=await requireSalesAccess(req);
    return {role:user.role,email:user.email,name:user.email};
  }
  const key=bearer(req);
  const entry=sessions.get(key);
  if (!entry || entry.expires<=Date.now()) { sessions.delete(key); return deny(); }
  return profile(await dbGetUserById(entry.id));
}
