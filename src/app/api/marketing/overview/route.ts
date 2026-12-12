import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Referral from "@/models/Referral";
import Employee from "@/models/Employee";
import Student from "@/models/Student";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();
    const url = new URL(request.url);
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
    const marketingEmployeeId = String(url.searchParams.get("marketingEmployeeId") || "").trim();

    const [employees, referrals, studentGroups] = await Promise.all([
      Employee.find({ isDeleted: false }).select("_id employeeId fullName department designation status").sort({ fullName: 1 }).lean(),
      Referral.find({}).sort({ name: 1 }).lean(),
      Student.aggregate([
        {
          $match: {
            $or: [
              { referralId: { $exists: true, $nin: ["", null] } },
              { referralName: { $exists: true, $nin: ["", null] } },
              { marketingEmployeeId: { $exists: true, $nin: ["", null] } },
            ],
          },
        },
        {
          $project: {
            _id: 1,
            name: { $ifNull: ["$fullName", { $ifNull: ["$studentName", { $ifNull: ["$name", ""] }] }] },
            stCode: { $ifNull: ["$stCode", { $ifNull: ["$studentCode", { $ifNull: ["$normalizedStCode", ""] }] }] },
            mobile: { $ifNull: ["$mobileNumber", { $ifNull: ["$studentMobile", { $ifNull: ["$phone", ""] }] }] },
            course: { $ifNull: ["$courseName", { $ifNull: ["$course", ""] }] },
            status: { $ifNull: ["$status", "ACTIVE"] },
            referralId: { $ifNull: ["$referralId", ""] },
            referralName: { $ifNull: ["$referralName", ""] },
            marketingEmployeeId: { $ifNull: ["$marketingEmployeeId", ""] },
            marketingEmployeeName: { $ifNull: ["$marketingEmployeeName", ""] },
            admissionDate: { $ifNull: ["$admissionDate", { $ifNull: ["$dateOfAdmission", null] }] },
          },
        },
        { $sort: { admissionDate: -1, name: 1 } },
        { $limit: 2000 },
      ]),
    ]);

    type StudentRow = { _id: unknown; name: string; stCode: string; mobile: string; course: string; status: string; referralId: string; referralName: string; marketingEmployeeId: string; marketingEmployeeName: string; admissionDate: unknown };
    const students = studentGroups as StudentRow[];

    const referralsByEmployee = new Map<string, Array<Record<string, unknown>>>();
    for (const r of referrals as Array<Record<string, unknown>>) {
      const empId = String(r.marketingEmployeeId || "");
      const list = referralsByEmployee.get(empId) || [];
      list.push(r);
      referralsByEmployee.set(empId, list);
    }

    const studentsByReferralId = new Map<string, StudentRow[]>();
    const studentsByReferralName = new Map<string, StudentRow[]>();
    const studentsByEmployee = new Map<string, StudentRow[]>();
    for (const s of students) {
      const rid = String(s.referralId || "");
      const rname = String(s.referralName || "").trim().toLowerCase();
      const eid = String(s.marketingEmployeeId || "");
      if (rid) { const l = studentsByReferralId.get(rid) || []; l.push(s); studentsByReferralId.set(rid, l); }
      if (rname) { const l = studentsByReferralName.get(rname) || []; l.push(s); studentsByReferralName.set(rname, l); }
      if (eid) { const l = studentsByEmployee.get(eid) || []; l.push(s); studentsByEmployee.set(eid, l); }
    }

    const qMatch = (value: string) => !q || value.toLowerCase().includes(q);

    const employeeRows = (employees as Array<Record<string, unknown>>).map((e) => {
      const id = String(e._id);
      const empReferrals = (referralsByEmployee.get(id) || []).map((r) => {
        const rid = String(r._id);
        const rname = String(r.name || "");
        const linked = [
          ...(studentsByReferralId.get(rid) || []),
          ...((studentsByReferralName.get(rname.toLowerCase()) || []).filter((s) => !String(s.referralId || ""))),
        ];
        // dedupe by _id
        const seen = new Set<string>();
        const uniq = linked.filter((s) => { const k = String(s._id); if (seen.has(k)) return false; seen.add(k); return true; });
        const filteredStudents = uniq.filter((s) => qMatch(String(s.name)) || qMatch(String(s.stCode)) || qMatch(String(s.mobile)) || qMatch(rname) || qMatch(String(e.fullName || "")));
        return {
          id: rid,
          name: rname,
          status: String(r.status || "Active"),
          phone: String(r.phone || ""),
          studentCount: uniq.length,
          students: filteredStudents.slice(0, 50).map((s) => ({ id: String(s._id), name: String(s.name || ""), stCode: String(s.stCode || ""), mobile: String(s.mobile || ""), course: String(s.course || ""), status: String(s.status || "") })),
        };
      }).filter((r) => !q || qMatch(r.name) || r.students.length > 0 || qMatch(String(e.fullName || "")));

      const directStudents = (studentsByEmployee.get(id) || []).filter((s) => !String(s.referralId || "") && !String(s.referralName || "").trim());
      const directFiltered = directStudents.filter((s) => qMatch(String(s.name)) || qMatch(String(s.stCode)) || qMatch(String(s.mobile)) || qMatch(String(e.fullName || "")));
      const totalStudents = empReferrals.reduce((sum, r) => sum + r.studentCount, 0) + directStudents.length;

      return {
        id,
        employeeId: String(e.employeeId || ""),
        name: String(e.fullName || ""),
        department: String(e.department || ""),
        designation: String(e.designation || ""),
        status: String(e.status || ""),
        referralCount: empReferrals.length,
        studentCount: totalStudents,
        referrals: empReferrals,
        directStudents: directFiltered.slice(0, 30).map((s) => ({ id: String(s._id), name: String(s.name || ""), stCode: String(s.stCode || ""), mobile: String(s.mobile || ""), course: String(s.course || ""), status: String(s.status || "") })),
      };
    }).filter((e) => {
      if (marketingEmployeeId && e.id !== marketingEmployeeId) return false;
      if (!q) return e.referralCount > 0 || e.studentCount > 0 || e.status === "Active";
      return qMatch(e.name) || qMatch(e.employeeId) || e.referrals.length > 0 || e.directStudents.length > 0;
    });

    const totals = {
      marketingEmployees: employeeRows.length,
      referrals: employeeRows.reduce((sum, e) => sum + e.referralCount, 0),
      referredStudents: employeeRows.reduce((sum, e) => sum + e.studentCount, 0),
      activeReferrals: (referrals as Array<Record<string, unknown>>).filter((r) => String(r.status) === "Active").length,
    };

    return NextResponse.json({ ok: true, totals, employees: employeeRows });
  } catch (error) {
    const message = error instanceof Error ? error.message : "MARKETING_OVERVIEW_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
