import { NextResponse } from "next/server";
import { readdir } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import IdCardTemplate from "@/models/IdCardTemplate";

export const runtime = "nodejs";
type TemplateField = { key: string; label: string; x: number; y: number; width: number; fontSize: number; color: string; weight: "normal" | "bold"; align: "left" | "center" | "right"; visible: boolean };
type TemplateApiItem = {
  key: string; name: string; courseMatcher: string; background: string;
  width: number; height: number;
  photo: { x: number; y: number; width: number; height: number };
  fields: TemplateField[]; active: boolean; id?: string;
};
const field = z.object({
  key: z.string().min(1).max(40), label: z.string().min(1).max(60),
  x: z.number().min(0).max(100), y: z.number().min(0).max(100), width: z.number().min(1).max(100),
  fontSize: z.number().min(6).max(48), color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  weight: z.enum(["normal","bold"]), align: z.enum(["left","center","right"]), visible: z.boolean()
});
const bodySchema = z.object({
  key: z.string().regex(/^[a-z0-9-]{2,50}$/), name: z.string().min(2).max(100),
  courseMatcher: z.string().min(2).max(100), background: z.string().regex(/^\/assets\/icardtemplates\/[A-Za-z0-9%._ -]+$/, "Template background must be an institute asset."),
  width: z.number().int().min(300).max(2400), height: z.number().int().min(500).max(3600),
  photo: z.object({x:z.number().min(0).max(100),y:z.number().min(0).max(100),width:z.number().min(1).max(100),height:z.number().min(1).max(100)}),
  fields: z.array(field).max(30), active: z.boolean()
});
export async function GET() {
  try {
    const user = await requireUser();
    await connectToDatabase();
    const templates = await IdCardTemplate.find(user.role === "SUPER_ADMIN" ? {} : {active:true}).sort({name:1}).lean();
    const directory = path.join(process.cwd(), "public", "assets", "icardtemplates");
    const files = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /\\.(jpe?g|png|webp)$/i.test(entry.name))
      .map(entry => entry.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
    const builtIn: TemplateApiItem[] = files.map((file, index) => {
      const normalized = file.toUpperCase();
      const semester = normalized.match(/SEM[- ]?(\\d+)/);
      const robotics = normalized.match(/ROBOTICS\\s+(1ST|2ND|3RD)/);
      const isSchool = normalized.includes("SCHOOL COURSE");
      const isDiploma = normalized.includes("DIPLOMA");
      const semesterNumber = semester ? Number(semester[1]) : 0;
      const roboticsYear = robotics ? ({ "1ST": 1, "2ND": 2, "3RD": 3 } as Record<string, number>)[robotics[1]] : 0;
      const key = semesterNumber ? `cfk-sm-${semesterNumber}` : roboticsYear ? `robotics-${roboticsYear}` : isSchool ? "school-course" : isDiploma ? "diploma" : `asset-${index + 1}`;
      const name = semesterNumber ? `Coding for Kids — SM ${semesterNumber}` : roboticsYear ? `Robotics ${roboticsYear} Year` : isSchool ? "School Course" : isDiploma ? "Diploma / Other Courses" : file.replace(/\\.[^.]+$/, "");
      const courseMatcher = semesterNumber ? `SM ${semesterNumber}` : roboticsYear ? `ROBOTICS ${roboticsYear} YEAR` : isSchool ? "SCHOOL COURSE" : "*";
      return { key, name, courseMatcher, background: `/assets/icardtemplates/${encodeURIComponent(file)}`, width: 638, height: 1011, photo: { x: 9, y: 27, width: 28, height: 28 }, fields: [], active: true };
    });
    const savedByKey = new Map(templates.map(template => [template.key, template]));
    const items: TemplateApiItem[] = builtIn.map(base => {
      const saved = savedByKey.get(base.key);
      if (!saved) return base;
      return {
        ...base,
        name: saved.name,
        courseMatcher: saved.courseMatcher,
        width: saved.width,
        height: saved.height,
        photo: saved.photo ? { x: saved.photo.x, y: saved.photo.y, width: saved.photo.width, height: saved.photo.height } : base.photo,
        fields: saved.fields.map(field => ({
          key: field.key, label: field.label, x: field.x, y: field.y, width: field.width,
          fontSize: field.fontSize, color: field.color, weight: field.weight, align: field.align, visible: field.visible
        })),
        active: saved.active,
        id: String(saved._id)
      };
    }).filter(item => item.active);
    const builtInKeys = new Set(builtIn.map(template => template.key));
    for (const saved of templates) {
      if (!builtInKeys.has(saved.key) && saved.photo) {
        items.push({
          key: saved.key, name: saved.name, courseMatcher: saved.courseMatcher,
          background: saved.background, width: saved.width, height: saved.height,
          photo: { x: saved.photo.x, y: saved.photo.y, width: saved.photo.width, height: saved.photo.height },
          fields: saved.fields.map(field => ({
            key: field.key, label: field.label, x: field.x, y: field.y, width: field.width,
            fontSize: field.fontSize, color: field.color, weight: field.weight, align: field.align, visible: field.visible
          })),
          active: saved.active, id: String(saved._id)
        });
      }
    }
    return NextResponse.json({items});
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({error:message==="UNAUTHENTICATED"?"Authentication required.":"Unable to load ID card templates."},{status:message==="UNAUTHENTICATED"?401:500});
  }
}
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (user.role !== "SUPER_ADMIN") return NextResponse.json({error:"Only the super admin can manage ID card templates."},{status:403});
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({error:"Invalid template settings.",issues:parsed.error.flatten()},{status:400});
    await connectToDatabase();
    const data = parsed.data;
    const saved = await IdCardTemplate.findOneAndUpdate(
      {key:data.key},
      {...data,updatedBy:new mongoose.Types.ObjectId(user.id)},
      {upsert:true,new:true,runValidators:true,setDefaultsOnInsert:true}
    ).lean();
    return NextResponse.json({ok:true,item:{...saved,id:String(saved?._id)}});
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({error:message==="UNAUTHENTICATED"?"Authentication required.":"Unable to save template."},{status:message==="UNAUTHENTICATED"?401:500});
  }
}
