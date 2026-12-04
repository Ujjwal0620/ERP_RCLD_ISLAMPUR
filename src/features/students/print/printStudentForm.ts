export type PrintableStudent = Record<string, unknown>;

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
const val = (...vs: unknown[]) => { const f = vs.find((v) => v !== undefined && v !== null && String(v).trim() !== ""); return f === undefined || f === null ? "" : String(f).trim(); };
const rec = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const fmtDate = (v: unknown) => { const s = val(v); if (!s) return ""; const d = new Date(s); return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" }); };
const tick = (yes: boolean) => `<span class="tick">${yes ? "&#10003;" : ""}</span>`;

export function buildRcldRegistrationFormHtml(raw: PrintableStudent): string {
  const s = rec(raw);
  const m = rec(s.masterProfile);
  const active = rec(s.activeEnrollment) || rec((Array.isArray(s.enrollments) ? s.enrollments[0] : null));
  const qRows = (Array.isArray(s.qualifications) ? s.qualifications : []).slice(0, 1).map((q) => rec(q));
  while (qRows.length < 1) qRows.push({});
  const enc = rec(s.enclosures);
  const name = val(s.applicantName, s.fullName, s.name, m.fullName);
  const father = val(s.fatherOrHusbandName, s.fatherName, m.fatherName);
  const mother = val(s.motherName, m.motherName);
  const dob = fmtDate(val(s.dateOfBirth, s.dob, m.dob));
  const sex = val(s.sex, s.gender, m.gender);
  const aadhaar = val(s.aadhaarNumber, s.aadhaarNo, s.idNumber);
  const aec = val(s.aecCode, "RCLD/ISL-001");
  const regn = val(s.regnNo, m.currentStCode, active.stCode);
  const course = val(s.courseName, s.course, active.courseName);
  const courseCode = val(s.courseCode, active.courseCode);
  const courseAndCode = course && courseCode ? `${course} (${courseCode})` : course || courseCode;
  const admission = fmtDate(val(s.admissionDate, s.dateOfAdmission, active.admissionDate));
  const photo = val(s.photoUrl, m.photoUrl);
  const present = val(s.presentAddress, s.sourceAddressRaw, s.address);
  const same = s.sameAsPresentAddress === true;
  const perm = same ? present : val(s.permanentAddress);
  const row = (label: string, value: unknown, wide = false) => `<div class="field${wide ? " wide" : ""}"><span class="lbl">${esc(label)}</span><span class="val">${esc(val(value)) || "&nbsp;"}</span></div>`;
  const qualRows = qRows.map((q) => `<tr>
    <td>${esc(val(q.examCourse, q.qualification)) || "&nbsp;"}</td>
    <td>${esc(val(q.collegeInstitute, q.institute, q.school)) || "&nbsp;"}</td>
    <td>${esc(val(q.boardUniversity, q.board, q.university)) || "&nbsp;"}</td>
    <td>${esc(val(q.year, q.passingYear)) || "&nbsp;"}</td>
    <td>${esc(val(q.percentage)) || "&nbsp;"}</td>
  </tr>`).join("");

  return `<!doctype html><html><head><meta charset="utf-8"/><title>Student Registration Form - ${esc(name || regn || "Student")}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #111; font: 12px/1.35 Arial, Helvetica, sans-serif; }
  .sheet { width: 190mm; min-height: 277mm; margin: 0 auto; }
  .head { display: grid; grid-template-columns: 18mm 1fr 42mm; gap: 8px; align-items: center; border: 1.5px solid #1a3a6b; padding: 8px 10px; }
  .logo { width: 16mm; height: 16mm; border: 1px solid #ccc; border-radius: 50%; display:flex; align-items:center; justify-content:center; font: 700 8px Arial; color:#1a3a6b; text-align:center; }
  .titles { text-align: center; }
  .titles b { display:block; font-size: 16px; color:#1a3a6b; letter-spacing:.3px; }
  .titles span { display:block; font-size: 11px; color:#333; margin-top:1px; }
  .titles h1 { margin: 4px 0 0; font-size: 14px; letter-spacing:.5px; text-decoration: underline; }
  .code { text-align:right; font-size: 10px; }
  .code b { display:block; font-size: 12px; color:#1a3a6b; }
  .bar { background:#1a3a6b; color:#fff; padding: 4px 8px; font-weight:700; font-size:11px; margin-top:8px; }
  .section { border:1px solid #1a3a6b; border-top:0; padding:8px; }
  .grid { display:grid; grid-template-columns: repeat(2, 1fr); gap: 6px 10px; }
  .grid3 { display:grid; grid-template-columns: repeat(3, 1fr); gap: 6px 10px; }
  .field { display:flex; gap:6px; min-width:0; }
  .field.wide { grid-column: 1 / -1; }
  .lbl { min-width: 110px; font-weight:700; color:#222; font-size:11px; }
  .val { flex:1; border-bottom: 1px dotted #555; min-height: 16px; padding: 0 2px; word-break: break-word; }
  .applicant { display:grid; grid-template-columns: 1fr 30mm; gap: 10px; }
  .photo { width:30mm; height:35mm; border:1px solid #333; display:flex; align-items:center; justify-content:center; font-size:10px; color:#666; overflow:hidden; background:#fafafa; }
  .photo img { width:100%; height:100%; object-fit:cover; }
  table { width:100%; border-collapse: collapse; font-size:11px; }
  th, td { border:1px solid #555; padding:4px 5px; vertical-align:top; }
  th { background:#eef3fb; color:#1a3a6b; font-weight:700; text-align:left; }
  .enclosures { display:grid; grid-template-columns: repeat(2,1fr); gap:4px 12px; font-size:11px; }
  .enc { display:flex; gap:6px; align-items:center; }
  .tick { width:13px; height:13px; border:1px solid #333; display:inline-flex; align-items:center; justify-content:center; font-size:10px; line-height:1; }
  .decl { font-size:11px; margin-top:4px; }
  .signs { display:grid; grid-template-columns: repeat(3,1fr); gap:20px; margin-top:28px; font-size:11px; }
  .sign { text-align:center; padding-top:4px; border-top:1px solid #333; }
  .meta { display:grid; grid-template-columns: repeat(2,1fr); gap:10px; margin-top:10px; font-size:11px; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .sheet { margin:0; width:auto; min-height:auto; } }
  @media screen { body { background:#e8edf4; padding:16px; } .sheet { background:#fff; padding:10mm; box-shadow:0 8px 30px rgba(16,29,54,.15); } }
</style></head><body>
<div class="sheet">
  <div class="head">
    <div class="logo">RCLD</div>
    <div class="titles">
      <b>RASHTRIYA COMPUTER LITERACY DRIVE</b>
      <span>RCLD / ISLAMPUR &bull; Deshbandhu Para, Islampur</span>
      <h1>STUDENT REGISTRATION FORM</h1>
    </div>
    <div class="code"><span>AEC CODE</span><b>${esc(aec)}</b></div>
  </div>

  <div class="bar">1. Office / Registration Details</div>
  <div class="section"><div class="grid3">
    ${row("Registration No.", regn)}
    ${row("Form No.", s.formNo)}
    ${row("HO Regn. No.", s.registrationNoHo)}
    ${row("Course & Code", courseAndCode, true)}
    ${row("Date of Admission", admission)}
    ${row("Reference", s.reference)}
  </div></div>

  <div class="bar">2. Applicant Details</div>
  <div class="section"><div class="applicant"><div class="grid">
    ${row("Applicant Name", name, true)}
    ${row("Father/Husband Name", father, true)}
    ${row("Mother's Name", mother, true)}
    ${row("Date of Birth", dob)}
    ${row("Sex/Gender", sex)}
    ${row("Nationality", val(s.nationality, "Indian"))}
    ${row("Aadhaar Number", aadhaar)}
  </div><div class="photo">${photo ? `<img src="${esc(photo)}" alt="Photo"/>` : "Photo"}</div></div></div>

  <div class="bar">3. Address Details</div>
  <div class="section"><div class="grid">
    ${row("Present Address", present, true)}
    ${row("Village/Ward", val(s.village, s.ward))}
    ${row("Post Office", val(s.postOffice, s.po))}
    ${row("Police Station", val(s.policeStation, s.ps))}
    ${row("District", s.district)}
    ${row("State", s.state)}
    ${row("PIN", val(s.pin, s.pincode))}
    ${row("Landmark", val(s.nearestLandmark, s.landmark))}
    ${row("Permanent Address", perm, true)}
    ${row("Permanent P.O.", s.permanentPostOffice)}
    ${row("Permanent P.S.", s.permanentPoliceStation)}
    ${row("Permanent District", s.permanentDistrict)}
    ${row("Permanent State", s.permanentState)}
    ${row("Permanent PIN", s.permanentPin)}
    ${row("Permanent Landmark", s.permanentNearestLandmark)}
  </div></div>

  <div class="bar">4. Contact Details</div>
  <div class="section"><div class="grid3">
    ${row("Mobile Number", val(s.mobileNumber, s.studentMobile, s.phone))}
    ${row("Guardian Contact", val(s.guardianContactNumber, s.altPhone))}
    ${row("WhatsApp", val(s.whatsappNumber, s.whatsapp))}
    ${row("Email", s.email, true)}
  </div></div>

  <div class="bar">5. Qualification Details</div>
  <div class="section"><table><thead><tr><th>Exam/Course</th><th>College/Institute</th><th>Board/University</th><th>Year</th><th>%</th></tr></thead><tbody>${qualRows}</tbody></table></div>

  <div class="bar">6. Enclosures & Declaration</div>
  <div class="section">
    <div class="enclosures">
      <div class="enc">${tick(enc.stampPhoto === true)} Stamp Size Photo</div>
      <div class="enc">${tick(enc.aadharBirthCert === true)} Aadhaar / Birth Certificate</div>
      <div class="enc">${tick(enc.marksheetCertificate === true)} Marksheet / Certificate</div>
      <div class="enc">${tick(enc.qualifyingCertificates === true)} Qualifying Certificates</div>
      <div class="enc">${tick(enc.matricAdmitCard === true)} Matric Admit Card</div>
    </div>
    <div class="decl">I hereby declare that the information furnished above is true and correct to the best of my knowledge and belief.</div>
    <div class="meta">
      <div><b>Date:</b> ${esc(fmtDate(val(s.declarationDate, s.admissionDate, s.createdAt)))}</div>
      <div><b>Place:</b> ${esc(val(s.declarationPlace, "Islampur"))}</div>
    </div>
    <div class="signs">
      <div class="sign">Student Signature</div>
      <div class="sign">Guardian Signature</div>
      <div class="sign">Authorized Signatory</div>
    </div>
  </div>
</div>
<script>window.addEventListener('load',function(){setTimeout(function(){window.focus();window.print();},350);});</script>
</body></html>`;
}

export function printStudentForm(raw: PrintableStudent) {
  const html = buildRcldRegistrationFormHtml(raw);
  const win = window.open("", "_blank", "width=980,height=900");
  if (!win) {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) { iframe.remove(); return; }
    doc.open(); doc.write(html); doc.close();
    // `onload` assigned after document.close() never fires in some browsers, so
    // print on a short timer once the written document is parsed.
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1000);
    }, 350);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
