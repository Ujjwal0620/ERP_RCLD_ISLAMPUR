import {NextResponse} from "next/server";
import {z} from "zod";
import {connectToDatabase} from "@/lib/db";
import {createSession} from "@/lib/auth";
import {getEnv} from "@/lib/env";
import User from "@/models/User";
import LoginAttempt,{type LoginAttemptDocument} from "@/models/LoginAttempt";
import {compare} from "bcryptjs";
import {createHash} from "node:crypto";
export const runtime="nodejs";export const dynamic="force-dynamic";
export const preferredRegion = "bom1";
const schema=z.object({identifier:z.string().trim().min(1).max(160),password:z.string().min(1).max(200)});
const WINDOW_MS=15*60*1000;const MAX_FAILURES=8;
export async function POST(request:Request){
 let stage="configuration";
 try{
  getEnv();
  const body=schema.safeParse(await request.json());
  if(!body.success)return NextResponse.json({error:"Enter your email/employee ID and password.",code:"INVALID_INPUT"},{status:400});
  stage="database";await connectToDatabase();
  stage="lookup";
  const identifier=body.data.identifier.toLowerCase();const ip=request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown";const key=createHash("sha256").update(ip+":"+identifier).digest("hex");
  const attempt=await LoginAttempt.findOne({key}).lean<LoginAttemptDocument|null>();
  if(attempt?.lockedUntil&&new Date(attempt.lockedUntil).getTime()>Date.now())return NextResponse.json({error:"Too many unsuccessful attempts. Wait 15 minutes and try again.",code:"LOGIN_RATE_LIMITED"},{status:429});
  const user=await User.findOne({$or:[{email:identifier},{employeeCode:identifier.toUpperCase()}]}).select("+passwordHash name email role status sessionVersion");
  stage="password";const passwordOk=user?await compare(body.data.password,user.passwordHash):false;
  if(!user||!passwordOk||user.status!=="ACTIVE"){
   const now=new Date();const sameWindow=attempt&&now.getTime()-new Date(attempt.windowStartedAt).getTime()<WINDOW_MS;const failures=sameWindow?attempt.failures+1:1;
   await LoginAttempt.findOneAndUpdate({key},{$set:{failures,windowStartedAt:sameWindow?attempt.windowStartedAt:now,lockedUntil:failures>=MAX_FAILURES?new Date(now.getTime()+WINDOW_MS):null,expiresAt:new Date(now.getTime()+86400000)}},{upsert:true,new:true,setDefaultsOnInsert:true});
   return NextResponse.json({error:"The email/employee ID or password is incorrect, or the account is disabled.",code:"INVALID_CREDENTIALS"},{status:401});
  }
  stage="session";await createSession({id:String(user._id),role:user.role,sessionVersion:user.sessionVersion});user.lastLoginAt=new Date();await user.save();await LoginAttempt.deleteOne({key});
  return NextResponse.json({ok:true,redirectTo:"/dashboard"});
 }catch(error){
  console.error("[auth/login]",{stage,message:error instanceof Error?error.message:"unknown_error"});
  if(stage==="configuration")return NextResponse.json({error:"Server sign-in configuration is incomplete. Set MONGODB_URI and AUTH_SECRET (at least 32 characters) in the deployment environment, then redeploy.",code:"AUTH_CONFIGURATION_ERROR"},{status:503});
  if(stage==="database"||stage==="lookup"||stage==="password")return NextResponse.json({error:"The ERP database is unavailable. Check MongoDB URI, network access and database-user permissions.",code:"DATABASE_UNAVAILABLE"},{status:503});
  return NextResponse.json({error:"The account could not be signed in because the session could not be created. Check AUTH_SECRET and try again.",code:"SESSION_CREATION_ERROR"},{status:503});
 }
}