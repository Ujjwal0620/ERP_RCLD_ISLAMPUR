export type PrintableStudent = Record<string, unknown>;

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));

// Never let null / undefined / "NaN" / empty strings reach the printed sheet.
const val = (...vs: unknown[]) => {
  const found = vs.find((v) => {
    if (v === undefined || v === null) return false;
    if (typeof v === "number" && Number.isNaN(v)) return false;
    const s = String(v).trim();
    return s !== "" && s !== "undefined" && s !== "null" && s !== "NaN";
  });
  return found === undefined || found === null ? "" : String(found).trim();
};

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

// DD/MM/YYYY, anchored to IST so a stored UTC-midnight date never shifts a day.
const fmtDate = (v: unknown) => {
  const s = val(v);
  if (!s) return "";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(d);
};

const field = (v: unknown) => esc(val(v));

const PHOTO_PLACEHOLDER = `<div style="width:100%;height:100%;background:#F1F5F9;display:flex;align-items:flex-end;justify-content:center;overflow:hidden;">
  <svg viewBox="0 0 100 122" width="100%" height="100%" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="50" cy="42" r="19" fill="#9CA3AF"/>
    <path d="M14 122c0-21 16-34 36-34s36 13 36 34z" fill="#9CA3AF"/>
  </svg>
</div>`;

export function buildRcldRegistrationFormHtml(raw: PrintableStudent): string {
  const s = rec(raw);
  const m = rec(s.masterProfile);
  const activeEnrollment = rec(s.activeEnrollment);
  const active = Object.keys(activeEnrollment).length
    ? activeEnrollment
    : rec(Array.isArray(s.enrollments) ? s.enrollments[0] : null);

  const fullName = val(s.applicantName, s.fullName, s.name, m.fullName);
  const fatherName = val(s.fatherOrHusbandName, s.fatherName, m.fatherName);
  const motherName = val(s.motherName, m.motherName);
  const dob = fmtDate(val(s.dateOfBirth, s.dob, m.dob));
  const gender = val(s.sex, s.gender, m.gender);
  const nationality = val(s.nationality, m.nationality);
  // Aadhaar must come only from the Aadhaar fields — never an internal ID card number.
  const aadharNumberOnly = val(s.aadhaarNumber, s.aadhaarNo, s.aadharNo, s.aadharNumber);

  const aecCode = val(s.aecCode) || "RCLD/ISL-001";
  const formNo = val(s.formNo, s.formNumber);
  const registrationNoAec = val(s.registrationNoAec, s.regnNo, active.stCode, m.currentStCode);
  const registrationNoHo = val(s.registrationNoHo, s.hoRegistrationNo);
  const course = val(s.courseName, s.course, active.courseName);
  const courseCode = val(s.courseCode, active.courseCode);
  const sameCourseAndCode = course !== "" && courseCode !== "" && course.toLowerCase() === courseCode.toLowerCase();
  const courseAndCode = course && courseCode && !sameCourseAndCode ? `${course} (${courseCode})` : course || courseCode;
  const dateOfAdmissionFormatted = fmtDate(val(s.admissionDate, s.dateOfAdmission, active.admissionDate));
  const reference = val(s.reference, s.referralName, s.marketingEmployeeName);

  // Match the profile edit form's address bindings (presentAddress = town/ward/village).
  const townWardVillage = val(s.presentAddress, s.wardVillage, s.village, s.ward);
  const postOffice = val(s.postOffice, s.po);
  const policeStation = val(s.policeStation, s.ps);
  const district = val(s.district);
  const state = val(s.state);
  const pinCode = val(s.pinCode, s.pin, s.pincode);
  const nearestLandmark = val(s.nearestLandmark, s.landmark);

  const studentMobile = val(s.mobileNumber, s.studentMobile, s.phone);
  const guardianMobile = val(s.guardianContactNumber, s.altPhone, s.phoneNumbers);
  const whatsappNumber = val(s.whatsappNumber, s.whatsapp);
  const emailAddress = val(s.email);

  const studentPhotoUrl = val(s.photoUrl, m.photoUrl);
  const enc = rec(s.enclosures);
  const hasPhoto = enc.stampPhoto === true;
  const hasIdProof = enc.aadharBirthCert === true;
  const hasMarksheet = enc.marksheetCertificate === true;

  const footerDate = fmtDate(val(s.declarationDate, s.admissionDate, s.dateOfAdmission));
  const footerPlace = val(s.declarationPlace, s.place);

  const qualifications = (Array.isArray(s.qualifications) ? s.qualifications : [])
    .map((q) => rec(q))
    .filter((q) =>
      [
        q.examCourse,
        q.qualification,
        q.collegeInstitute,
        q.institute,
        q.college,
        q.school,
        q.boardUniversity,
        q.board,
        q.university,
        q.year,
        q.passingYear,
        q.percentage,
      ].some((v) => val(v) !== ""),
    )
    .slice(0, 5);

  const qualRow = (q: Record<string, unknown>) => `<tr>
          <td style="border: 1.2px solid #0F172A; padding: 4px 5px; height: 26px; font-size: 8.5pt;">${field(val(q.examCourse, q.qualification))}</td>
          <td style="border: 1.2px solid #0F172A; padding: 4px 5px; height: 26px; font-size: 8.5pt;">${field(val(q.collegeInstitute, q.institute, q.college, q.school))}</td>
          <td style="border: 1.2px solid #0F172A; padding: 4px 5px; height: 26px; font-size: 8.5pt;">${field(val(q.boardUniversity, q.board, q.university))}</td>
          <td style="border: 1.2px solid #0F172A; padding: 4px 5px; height: 26px; font-size: 8.5pt; text-align: center;">${field(val(q.year, q.passingYear))}</td>
          <td style="border: 1.2px solid #0F172A; padding: 4px 5px; height: 26px; font-size: 8.5pt; text-align: center;">${field(val(q.percentage))}</td>
        </tr>`;

  const qualRows = qualifications.length ? qualifications.map(qualRow).join("\n        ") : qualRow({});

  const logoUrl =
    typeof window !== "undefined" && window.location ? `${window.location.origin}/assets/logo.png` : "/assets/logo.png";

  const photoBlock = studentPhotoUrl
    ? `<img src="${esc(studentPhotoUrl)}" alt="Student Photo" style="width: 100%; height: 100%; object-fit: cover; object-position: top center;" />`
    : PHOTO_PLACEHOLDER;

  const dobBlock = dob
    ? esc(dob)
    : `<span style="color:#CBD5E1;font-weight:600;letter-spacing:1px;">DD / MM / YYYY</span>`;

  return `<!doctype html><html><head><meta charset="utf-8"/>
<title>Student Registration Form - ${esc(fullName || registrationNoAec || "Student")}</title>
<style>
  @page {
    size: A4 portrait;
    margin: 7mm 9mm;
  }

  @media print {
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body * {
      visibility: hidden;
    }
    #rcld-print-registration-sheet,
    #rcld-print-registration-sheet * {
      visibility: visible;
    }
    #rcld-print-registration-sheet {
      position: fixed !important;
      left: 0 !important;
      top: 0 !important;
      width: 192mm !important;
      height: 281mm !important;
      max-height: 281mm !important;
      overflow: hidden !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
  }

  #rcld-print-registration-sheet {
    width: 192mm;
    height: 281mm;
    box-sizing: border-box;
    background: #ffffff;
    font-family: Arial, Helvetica, sans-serif;
    color: #111827;
    display: flex;
    flex-direction: column;
    padding: 1mm 1mm;
  }

  .rcld-sec-bar {
    background-color: #0B4D96;
    color: #ffffff;
    font-size: 10.5pt;
    font-weight: 700;
    padding: 3.5px 10px;
    line-height: 1.25;
    border-radius: 5px 5px 0 0;
  }

  .rcld-sec-bar-full {
    background-color: #0B4D96;
    color: #ffffff;
    font-size: 10.5pt;
    font-weight: 700;
    padding: 3.5px 10px;
    line-height: 1.25;
    border-radius: 5px;
  }

  .rcld-field-row {
    display: flex;
    align-items: flex-end;
    width: 100%;
  }

  .rcld-lbl {
    font-size: 8.8pt;
    font-weight: 700;
    color: #111827;
    white-space: nowrap;
    line-height: 1.2;
  }

  .rcld-line {
    flex: 1;
    border-bottom: 1.2px solid #1E508A;
    min-height: 15px;
    padding: 0 5px 1px 6px;
    font-size: 9pt;
    font-weight: 600;
    color: #000000;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style></head>
<body>

<div id="rcld-print-registration-sheet">

  <!-- 1. TOP HEADER BLOCK -->
  <div style="display: flex; align-items: center; gap: 12px; padding-bottom: 6px; border-bottom: 1px solid #CBD5E1; margin-bottom: 6px;">
    <!-- Left RCLD Logo -->
    <div style="width: 82px; height: 82px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;">
      <img src="${esc(logoUrl)}" alt="RCLD Logo" style="width: 82px; height: 82px; object-fit: contain;" />
    </div>

    <!-- Center Titles + RCLD Islampur Pill -->
    <div style="flex: 1; text-align: center;">
      <div style="font-size: 17pt; font-weight: 800; color: #0B4D96; text-transform: uppercase; letter-spacing: 0.2px; line-height: 1.15;">
        RASHTRIYA COMPUTER LITERACY DRIVE
      </div>
      <div style="font-size: 12.5pt; font-weight: 700; color: #0B4D96; margin-top: 2px; line-height: 1.2;">
        Student Registration Form
      </div>
      <div style="display: flex; align-items: center; justify-content: center; margin-top: 5px; width: 100%;">
        <div style="flex: 1; height: 1.5px; background-color: #0B4D96; margin-right: 6px;"></div>
        <div style="background-color: #0B4D96; color: #ffffff; font-size: 13pt; font-weight: 700; padding: 3px 34px; border-radius: 999px; line-height: 1.2; white-space: nowrap;">
          RCLD Islampur
        </div>
        <div style="flex: 1; height: 1.5px; background-color: #0B4D96; margin-left: 6px;"></div>
      </div>
    </div>
  </div>

  <!-- 2. OFFICE / REGISTRATION DETAILS -->
  <div style="margin-bottom: 6px;">
    <div class="rcld-sec-bar">Office / Registration Details</div>
    <div style="border: 1.3px solid #0B4D96; border-top: none; border-radius: 0 0 6px 6px; display: flex;">
      <!-- Left 72% -->
      <div style="width: 72%; padding: 6px 10px; border-right: 1.3px solid #0B4D96; display: flex; flex-direction: column; gap: 7px; box-sizing: border-box;">
        <div style="display: flex; gap: 10px;">
          <div class="rcld-field-row" style="flex: 0.92;">
            <span class="rcld-lbl">AEC Code&nbsp;</span>
            <span class="rcld-line" style="text-align: center;">${esc(aecCode)}</span>
          </div>
          <div class="rcld-field-row" style="flex: 1.08;">
            <span class="rcld-lbl">Course and course code&nbsp;</span>
            <span class="rcld-line">${esc(courseAndCode)}</span>
          </div>
        </div>
        <div style="display: flex; gap: 10px;">
          <div class="rcld-field-row" style="flex: 0.92;">
            <span class="rcld-lbl">Registration No (AEC)&nbsp;</span>
            <span class="rcld-line">${esc(registrationNoAec)}</span>
          </div>
          <div class="rcld-field-row" style="flex: 1.08;">
            <span class="rcld-lbl">Date Of admission&nbsp;</span>
            <span class="rcld-line">${esc(dateOfAdmissionFormatted)}</span>
          </div>
        </div>
        <div class="rcld-field-row">
          <span class="rcld-lbl">Reference&nbsp;</span>
          <span class="rcld-line">${esc(reference)}</span>
        </div>
      </div>
      <!-- Right 28% -->
      <div style="width: 28%; padding: 6px 10px; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; box-sizing: border-box;">
        <div class="rcld-field-row">
          <span class="rcld-lbl">Form No.&nbsp;</span>
          <span class="rcld-line">${esc(formNo)}</span>
        </div>
        <div>
          <div class="rcld-lbl" style="margin-bottom: 3px;">Registration No.(HO)</div>
          <div class="rcld-line" style="width: 100%; box-sizing: border-box;">${esc(registrationNoHo)}</div>
        </div>
      </div>
    </div>
  </div>

  <!-- 3. APPLICANT DETAILS (WITH PASSPORT PHOTO INSIDE ON RIGHT) -->
  <div style="margin-bottom: 6px;">
    <div class="rcld-sec-bar">Applicant Details</div>
    <div style="border: 1.3px solid #0B4D96; border-top: none; border-radius: 0 0 6px 6px; padding: 7px 10px; display: flex; align-items: stretch; gap: 14px;">
      <!-- Left Fields -->
      <div style="flex: 1; display: flex; flex-direction: column; justify-content: space-between; gap: 7px;">
        <div class="rcld-field-row">
          <span class="rcld-lbl" style="width: 96px; flex-shrink: 0;">Full Name</span>
          <span class="rcld-line">${esc(fullName)}</span>
        </div>
        <div class="rcld-field-row">
          <span class="rcld-lbl" style="width: 96px; flex-shrink: 0;">Father's Name</span>
          <span class="rcld-line">${esc(fatherName)}</span>
        </div>
        <div class="rcld-field-row">
          <span class="rcld-lbl" style="width: 96px; flex-shrink: 0;">Mother's Name</span>
          <span class="rcld-line">${esc(motherName)}</span>
        </div>
        <div style="display: flex; gap: 12px;">
          <div class="rcld-field-row" style="flex: 1.05;">
            <span class="rcld-lbl" style="width: 96px; flex-shrink: 0;">Date of Birth</span>
            <span class="rcld-line" style="text-align: center;">
              ${dobBlock}
            </span>
          </div>
          <div class="rcld-field-row" style="flex: 0.95;">
            <span class="rcld-lbl">Nationality&nbsp;</span>
            <span class="rcld-line">${esc(nationality)}</span>
          </div>
        </div>
        <div style="display: flex; gap: 12px;">
          <div class="rcld-field-row" style="flex: 0.75;">
            <span class="rcld-lbl" style="width: 96px; flex-shrink: 0;">Gender</span>
            <span class="rcld-line">${esc(gender)}</span>
          </div>
          <div class="rcld-field-row" style="flex: 1.25;">
            <span class="rcld-lbl">Aadhar No.&nbsp;</span>
            <span class="rcld-line">${esc(aadharNumberOnly)}</span>
          </div>
        </div>
      </div>

      <!-- Right Passport Photo Frame -->
      <div style="width: 112px; height: 122px; flex-shrink: 0; border: 1.5px solid #94A3B8; padding: 3px; background: #ffffff; box-sizing: border-box; align-self: center;">
        ${photoBlock}
      </div>
    </div>
  </div>

  <!-- 4. ADDRESS DETAILS (SEPARATE SHARP RECTANGULAR BOX BELOW BLUE BAR) -->
  <div style="margin-bottom: 6px;">
    <div class="rcld-sec-bar-full" style="border-radius: 4px; margin-bottom: 5px;">Address Details</div>
    <div style="border: 1.8px solid #0B3D78; padding: 7px 10px; display: flex; flex-direction: column; gap: 7px;">
      <div class="rcld-field-row">
        <span class="rcld-lbl" style="width: 124px; flex-shrink: 0;">Town/Ward/Village:-</span>
        <span class="rcld-line">${esc(townWardVillage)}</span>
      </div>

      <div style="display: flex; gap: 14px;">
        <div class="rcld-field-row" style="width: 56%;">
          <span class="rcld-lbl" style="width: 124px; flex-shrink: 0;">Post Office:-</span>
          <span class="rcld-line">${esc(postOffice)}</span>
        </div>
        <div class="rcld-field-row" style="width: 44%;">
          <span class="rcld-lbl">Pin:-&nbsp;</span>
          <span class="rcld-line">${esc(pinCode)}</span>
        </div>
      </div>

      <div style="display: flex; gap: 14px;">
        <div class="rcld-field-row" style="width: 56%;">
          <span class="rcld-lbl" style="width: 124px; flex-shrink: 0;">Police Station:-</span>
          <span class="rcld-line">${esc(policeStation)}</span>
        </div>
        <div class="rcld-field-row" style="width: 44%;">
          <span class="rcld-lbl">Nearest Land Mark&nbsp;</span>
          <span class="rcld-line">${esc(nearestLandmark)}</span>
        </div>
      </div>

      <div style="display: flex; gap: 14px;">
        <div class="rcld-field-row" style="width: 56%;">
          <span class="rcld-lbl" style="width: 124px; flex-shrink: 0;">District:-</span>
          <span class="rcld-line">${esc(district)}</span>
        </div>
        <div class="rcld-field-row" style="width: 44%;">
          <span class="rcld-line"></span>
        </div>
      </div>

      <div style="display: flex; gap: 14px;">
        <div class="rcld-field-row" style="width: 56%;">
          <span class="rcld-lbl" style="width: 124px; flex-shrink: 0;">State:-</span>
          <span class="rcld-line">${esc(state)}</span>
        </div>
        <div style="width: 44%;"></div>
      </div>
    </div>
  </div>

  <!-- 5. CONTACT DETAILS (NO OUTER SIDE/BOTTOM BORDER — CENTER BLUE DIVIDER ONLY) -->
  <div style="margin-bottom: 5px;">
    <div class="rcld-sec-bar">Contact Details</div>
    <div style="display: flex; padding: 5px 0 3px 0;">
      <div style="width: 50%; padding: 2px 14px 2px 6px; border-right: 1.5px solid #0B4D96; display: flex; flex-direction: column; gap: 6px; box-sizing: border-box;">
        <div class="rcld-field-row">
          <span class="rcld-lbl" style="width: 122px; flex-shrink: 0;">Student Mobile No.</span>
          <span class="rcld-line">${esc(studentMobile)}</span>
        </div>
        <div class="rcld-field-row">
          <span class="rcld-lbl" style="width: 122px; flex-shrink: 0;">Guardian Mobile No.</span>
          <span class="rcld-line">${esc(guardianMobile)}</span>
        </div>
      </div>
      <div style="width: 50%; padding: 2px 6px 2px 14px; display: flex; flex-direction: column; gap: 6px; box-sizing: border-box;">
        <div class="rcld-field-row">
          <span class="rcld-lbl" style="width: 112px; flex-shrink: 0;">Whatsapp Number</span>
          <span class="rcld-line">${esc(whatsappNumber)}</span>
        </div>
        <div class="rcld-field-row">
          <span class="rcld-lbl" style="width: 112px; flex-shrink: 0;">Email Address</span>
          <span class="rcld-line">${esc(emailAddress)}</span>
        </div>
      </div>
    </div>
  </div>

  <!-- 6. QUALIFICATION DETAILS (WHITE HEADER ROW, BLACK BORDERS, NO MID-WORD WRAP) -->
  <div style="margin-bottom: 6px;">
    <div class="rcld-sec-bar-full" style="margin-bottom: 5px;">Qualification Details</div>
    <table style="width: 100%; border-collapse: collapse; table-layout: fixed; border: 1.2px solid #0F172A;">
      <thead>
        <tr style="background: #ffffff;">
          <th style="width: 22%; border: 1.2px solid #0F172A; padding: 5px 3px; font-size: 8.5pt; font-weight: 700; text-align: center; word-break: normal;">Class/Semester/Course</th>
          <th style="width: 33%; border: 1.2px solid #0F172A; padding: 5px 3px; font-size: 8.5pt; font-weight: 700; text-align: center; word-break: normal;">Institute/School/College</th>
          <th style="width: 23%; border: 1.2px solid #0F172A; padding: 5px 3px; font-size: 8.5pt; font-weight: 700; text-align: center; word-break: normal;">Board/Council/University</th>
          <th style="width: 8%; border: 1.2px solid #0F172A; padding: 5px 3px; font-size: 8.5pt; font-weight: 700; text-align: center; word-break: normal;">Year</th>
          <th style="width: 14%; border: 1.2px solid #0F172A; padding: 5px 3px; font-size: 8.5pt; font-weight: 700; text-align: center; line-height: 1.2; word-break: normal;">Percentage<br/>Of Marks</th>
        </tr>
      </thead>
      <tbody>
        ${qualRows}
      </tbody>
    </table>
  </div>

  <!-- 7. ENCLOSURES (OPEN CHECKBOX ROW BELOW BLUE BAR) -->
  <div>
    <div class="rcld-sec-bar-full">Enclosures</div>
    <div style="display: flex; align-items: center; gap: 22px; padding: 8px 4px 4px 2px;">
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="width: 17px; height: 17px; border: 1.8px solid #0B4D96; display: inline-flex; align-items: center; justify-content: center; font-size: 11pt; font-weight: 800; color: #0B4D96;">${hasPhoto ? "✓" : ""}</span>
        <span class="rcld-lbl">Passport Size Photograph</span>
      </div>
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="width: 17px; height: 17px; border: 1.8px solid #0B4D96; display: inline-flex; align-items: center; justify-content: center; font-size: 11pt; font-weight: 800; color: #0B4D96;">${hasIdProof ? "✓" : ""}</span>
        <span class="rcld-lbl">Aadhar/Birth Certificate</span>
      </div>
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="width: 17px; height: 17px; border: 1.8px solid #0B4D96; display: inline-flex; align-items: center; justify-content: center; font-size: 11pt; font-weight: 800; color: #0B4D96;">${hasMarksheet ? "✓" : ""}</span>
        <span class="rcld-lbl">Marksheet / Certificate</span>
      </div>
    </div>
  </div>

  <!-- 8. FOOTER (DATE, PLACE, STUDENT SIGNATURE) -->
  <div style="margin-top: auto; padding-top: 22px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px;">
    <div style="width: 24%; text-align: center;">
      <div style="min-height: 15px; font-size: 8.8pt; font-weight: 600;">${esc(footerDate)}</div>
      <div style="border-top: 1px solid #64748B; padding-top: 4px; font-size: 8.8pt; font-weight: 700;">Date</div>
    </div>
    <div style="width: 26%; text-align: center;">
      <div style="min-height: 15px; font-size: 8.8pt; font-weight: 600;">${esc(footerPlace)}</div>
      <div style="border-top: 1px solid #64748B; padding-top: 4px; font-size: 8.8pt; font-weight: 700;">Place</div>
    </div>
    <div style="width: 42%; text-align: center;">
      <div style="min-height: 15px;"></div>
      <div style="border-top: 1px solid #64748B; padding-top: 4px; font-size: 8.8pt; font-weight: 700;">Student Signature</div>
    </div>
  </div>

</div>
<script>
(function () {
  var printed = false;
  function go() {
    if (printed) return;
    printed = true;
    try { window.focus(); } catch (e) {}
    window.print();
  }
  function ready() {
    var images = [].slice.call(document.images || []);
    var waits = images.map(function (img) {
      if (img.complete) return Promise.resolve();
      return new Promise(function (resolve) {
        img.addEventListener("load", resolve);
        img.addEventListener("error", resolve);
      });
    });
    Promise.all(waits).then(function () { setTimeout(go, 120); });
    // Never hang the dialog on a remote image that refuses to load.
    setTimeout(go, 2500);
  }
  if (document.readyState === "complete") ready();
  else window.addEventListener("load", ready);
})();
</script>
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
    if (!doc) {
      iframe.remove();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    // The written document waits for its own images and then calls print();
    // clean up the iframe once the dialog has had time to open.
    setTimeout(() => iframe.remove(), 60000);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
