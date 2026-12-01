"use client";
import { useRouter } from "next/navigation";
import IdCardModalButton from "@/components/id-card/IdCardModalButton";
import { photoProxyUrl, type IdCardStudent } from "@/lib/id-card-engine";

export type IssueItem = {
  id: string;
  idCardNumber: string;
  idCardSerial?: number;
  studentId: string;
  formNo: string;
  regnNo: string;
  applicantName: string;
  photoUrl: string;
  course: string;
  cardCategory: "Diploma" | "Coding for Kids";
  templateName: string;
  batch: string;
  mobile: string;
  issuedAt: string;
  lastDownloadedAt: string;
  status: "Downloaded";
};

const displayDate = (value: string) => value ? new Date(value).toLocaleString("en-IN") : "—";

export default function IdCardIssueClient({ items, counts }: { items: IssueItem[]; counts: { total: number; diploma: number; coding: number } }) {
  const router = useRouter();
  return <section>
    <div className="page-heading"><div><span className="eyebrow">STUDENT IDENTITY</span><h1>ID Card Issue Register</h1><p>Every confirmed JPG download is logged here with its permanent sequential number.</p></div></div>
    <div className="import-kpis"><div><b>{counts.total}</b><span>Total ID cards issued</span></div><div><b>{counts.diploma}</b><span>Diploma</span></div><div><b>{counts.coding}</b><span>Coding for Kids</span></div></div>
    {items.length === 0 ? <div className="notice-panel"><b>No issued cards found</b><p>Download a card from a student profile or the Student I-Cards page to create the first register entry.</p></div> : <div className="student-table-wrap"><table className="student-table"><thead><tr><th>Photo</th><th>ID Card No.</th><th>Regn No.</th><th>Student</th><th>Course / category</th><th>Batch</th><th>Mobile</th><th>Issued at</th><th>Last downloaded</th><th>Status</th><th>Action</th></tr></thead><tbody>{items.map(item => {
      const student: IdCardStudent = {
        id: item.studentId,
        name: item.applicantName,
        fatherName: "",
        registration: item.regnNo,
        regnNo: item.regnNo,
        idCardNumber: item.idCardNumber,
        isIdDownloaded: true,
        course: item.course,
        phone: item.mobile,
        photoUrl: item.photoUrl,
        batch: item.batch,
        formNo: item.formNo,
        templateName: item.templateName,
        cardCategory: item.cardCategory
      };
      return <tr key={item.id}><td><img src={photoProxyUrl(student)} alt="" width="36" height="36" className="id-issue-photo"/></td><td><b>{item.idCardNumber}</b></td><td>{item.regnNo || "—"}</td><td><b>{item.applicantName}</b><small>{item.formNo ? `Form ${item.formNo}` : "—"}</small></td><td><b>{item.course || "—"}</b><small>{item.cardCategory}</small></td><td>{item.batch || "—"}</td><td>{item.mobile || "—"}</td><td>{displayDate(item.issuedAt)}</td><td>{displayDate(item.lastDownloadedAt)}</td><td><span className="id-downloaded-badge">Downloaded</span></td><td><IdCardModalButton student={student} label="Re-Download JPG" className="table-link" onDownloaded={() => router.refresh()}/></td></tr>;
    })}</tbody></table></div>}
  </section>;
}
