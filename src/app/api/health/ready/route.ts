import {NextResponse} from "next/server";
import mongoose from "mongoose";
import {z} from "zod";
import {connectToDatabase} from "@/lib/db";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(){
 const env=z.object({MONGODB_URI:z.string().min(1),AUTH_SECRET:z.string().min(32)}).safeParse({MONGODB_URI:process.env.MONGODB_URI,AUTH_SECRET:process.env.AUTH_SECRET});
 let database="not_connected";if(env.success){try{await connectToDatabase();database=mongoose.connection.readyState===1?"connected":"not_connected";}catch{database="connection_failed";}}
 const ready=env.success&&database==="connected";
 return NextResponse.json({status:ready?"ready":"not_ready",checks:{database,mongodbConfiguration:process.env.MONGODB_URI?"present":"missing",authSecretConfiguration:process.env.AUTH_SECRET&&process.env.AUTH_SECRET.length>=32?"valid":"missing_or_too_short"},timestamp:new Date().toISOString()},{status:ready?200:503});
}