import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { escapeRegex } from "@/lib/id-card-data";
import { idCardIssueSortPipeline } from "@/lib/student-sort";
import IdCardIssue from "@/models/IdCardIssue";

export const runtime = "nodejs";

const PAGE_SIZES = [25, 50, 100, 500];

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    const params = new URL(request.url).searchParams;
    const q = (params.get("q") || "").trim().slice(0, 100);
    const category = params.get("category") || "All";
    const requestedPage = Math.max(1, Math.min(10000, Number.parseInt(params.get("page") || "1", 10) || 1));
    const requestedLimit = Number.parseInt(params.get("limit") || "100", 10);
    const limit = PAGE_SIZES.includes(requestedLimit) ? requestedLimit : 100;
    const filter: Record<string, unknown> = { status: "Downloaded" };
    const clauses: Record<string, unknown>[] = [];
    if (category === "Diploma" || category === "Coding for Kids") filter.cardCategory = category;
    if (q) {
      const regex = new RegExp(escapeRegex(q), "i");
      clauses.push({ $or: [{ idCardNumber: regex }, { regnNo: regex }, { formNo: regex }, { applicantName: regex }, { mobile: regex }, { course: regex }] });
    }
    if (clauses.length) filter.$and = clauses;
    const countFilter = category === "Diploma" || category === "Coding for Kids" ? { status: "Downloaded", ...(clauses.length ? { $and: clauses } : {}) } : filter;
    await connectToDatabase();
    const [total, diploma, coding] = await Promise.all([
      IdCardIssue.countDocuments(countFilter),
      IdCardIssue.countDocuments({ ...countFilter, cardCategory: "Diploma" }),
      IdCardIssue.countDocuments({ ...countFilter, cardCategory: "Coding for Kids" })
    ]);
    const pages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(requestedPage, pages);
    const docs = await IdCardIssue.aggregate(idCardIssueSortPipeline(filter, (page - 1) * limit, limit));
    const items = docs.map(item => ({
      id: String(item._id),
      idCardNumber: item.idCardNumber,
      studentId: String(typeof item.studentId === "object" && item.studentId && "_id" in item.studentId ? item.studentId._id : item.studentId),
      masterStudentId: item.masterStudentId ? String(item.masterStudentId) : "",
      formNo: item.formNo || "",
      regnNo: item.regnNo || "",
      applicantName: item.applicantName || "Name not recorded",
      photoUrl: item.photoUrl || "",
      course: item.course || "",
      cardCategory: item.cardCategory,
      templateName: item.templateName || "",
      batch: item.batch || "",
      mobile: item.mobile || "",
      issuedAt: item.issuedAt ? new Date(item.issuedAt).toISOString() : "",
      lastDownloadedAt: item.lastDownloadedAt ? new Date(item.lastDownloadedAt).toISOString() : "",
      status: item.status,
      idCardSerial: item.idCardSerial || 0
    }));
    return NextResponse.json({ items, total, counts: { total, diploma, coding }, pagination: { page, limit, total, pages } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to view issued cards." }, { status: 403 });
    console.error("[id-card-issues]", message);
    return NextResponse.json({ error: "Unable to load the ID card issue register." }, { status: 500 });
  }
}
