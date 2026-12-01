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
  status: "Issued" | "Pending" | "Downloaded";
};

const displayDate = (value: string) =>
  value ? new Date(value).toLocaleString("en-IN") : "—";

export default function IdCardIssueClient({
  items,
  tab = "issued",
  counts,
}: {
  items: IssueItem[];
  tab?: "issued" | "pending";
  counts: {
    total: number;
    issued?: number;
    pending?: number;
    diploma: number;
    coding: number;
  };
}) {
  const router = useRouter();
  const isIssued = tab === "issued";
  return (
    <section>
      <div className="import-kpis">
        <div>
          <b>{counts.total}</b>
          <span>{isIssued ? "Total ID cards issued" : "Pending students"}</span>
        </div>
        <div>
          <b>{counts.diploma}</b>
          <span>Diploma</span>
        </div>
        <div>
          <b>{counts.coding}</b>
          <span>Coding for Kids</span>
        </div>
      </div>
      {items.length === 0 ? (
        <div className="notice-panel">
          <b>
            {isIssued ? "No issued cards found" : "No pending students found"}
          </b>
          <p>
            {isIssued
              ? "Download a card from a student profile or the Student I-Cards page to create the first register entry."
              : "All students in this view already have an issued ID card."}
          </p>
        </div>
      ) : (
        <div className="student-table-wrap">
          <table className="student-table">
            <thead>
              <tr>
                <th>Photo</th>
                <th>ID Card No.</th>
                <th>Regn No.</th>
                <th>Student</th>
                <th>Course / category</th>
                <th>Batch</th>
                <th>Mobile</th>
                {isIssued && (
                  <>
                    <th>Issued at</th>
                    <th>Last downloaded</th>
                  </>
                )}
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const student: IdCardStudent = {
                  id: item.studentId,
                  name: item.applicantName,
                  fatherName: "",
                  registration: item.regnNo,
                  regnNo: item.regnNo,
                  idCardNumber: item.idCardNumber,
                  isIdDownloaded:
                    item.status === "Issued" || item.status === "Downloaded",
                  course: item.course,
                  phone: item.mobile,
                  photoUrl: item.photoUrl,
                  batch: item.batch,
                  formNo: item.formNo,
                  templateName: item.templateName,
                  cardCategory: item.cardCategory,
                };
                const statusLabel =
                  item.status === "Pending" ? "Pending" : "Downloaded";
                return (
                  <tr key={item.id}>
                    <td>
                      <img
                        src={photoProxyUrl(student)}
                        alt=""
                        width="36"
                        height="36"
                        className="id-issue-photo"
                      />
                    </td>
                    <td>
                      <b>{item.idCardNumber || "—"}</b>
                    </td>
                    <td>{item.regnNo || "—"}</td>
                    <td>
                      <b>{item.applicantName}</b>
                      <small>{item.formNo ? `Form ${item.formNo}` : "—"}</small>
                    </td>
                    <td>
                      <b>{item.course || "—"}</b>
                      <small>{item.cardCategory}</small>
                    </td>
                    <td>{item.batch || "—"}</td>
                    <td>{item.mobile || "—"}</td>
                    {isIssued && (
                      <>
                        <td>{displayDate(item.issuedAt)}</td>
                        <td>{displayDate(item.lastDownloadedAt)}</td>
                      </>
                    )}
                    <td>
                      <span
                        className={
                          statusLabel === "Pending"
                            ? "id-pending-badge"
                            : "id-downloaded-badge"
                        }
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <td>
                      <IdCardModalButton
                        student={student}
                        label={
                          statusLabel === "Pending"
                            ? "Issue ID Card"
                            : "Re-Download JPG"
                        }
                        className="table-link"
                        onDownloaded={() => router.refresh()}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
