const fs = require("node:fs");
const path = require("node:path");
const dns = require("node:dns");
const XLSX = require("xlsx");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_FIRST_FILE = "C:/Users/karma/Downloads/Admission List 01.04.2025 TO 17.11.2026.xlsx";
const DEFAULT_SECOND_FILE = "C:/Users/karma/Downloads/Admission list 18-11-26 to 30-11-26.xlsx";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const IST_TIME_ZONE = "Asia/Kolkata";
const pad = (value) => String(value).padStart(2, "0");
const dateKeyFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function parseArgs(argv) {
  const result = { apply: false, fallbackShift: false, excel: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") result.apply = true;
    else if (arg === "--dry-run") result.apply = false;
    else if (arg === "--fallback-shift") result.fallbackShift = true;
    else if (arg === "--excel" || arg === "--file") {
      const next = argv[index + 1];
      if (!next) throw new Error(`${arg} requires a file path`);
      result.excel.push(next);
      index += 1;
    } else if (arg.startsWith("--excel=")) result.excel.push(arg.slice("--excel=".length));
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (result.excel.length === 0) {
    result.excel.push(DEFAULT_FIRST_FILE);
    if (fs.existsSync(DEFAULT_SECOND_FILE)) result.excel.push(DEFAULT_SECOND_FILE);
  }
  return result;
}

function keyFromDate(date) {
  const parts = dateKeyFormatter.formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function keyFromParts(year, month, day) {
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return "";
  if (month < 1 || month > 12 || day < 1 || day > 31) return "";
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  return `${year}-${pad(month)}-${pad(day)}`;
}

function istKey(value) {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : keyFromDate(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    if (value > 20000 && value < 80000) return excelSerialKey(value);
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : keyFromDate(date);
  }
  const text = String(value).trim();
  if (!text) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split("-").map(Number);
    return keyFromParts(year, month, day);
  }
  const dmy = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const third = Number(dmy[3]);
    if (first > 31) {
      const year = first < 100 ? 2000 + first : first;
      return keyFromParts(year, second, third);
    }
    const year = dmy[3].length === 2 ? 2000 + third : third;
    return keyFromParts(year, second, first);
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? "" : keyFromDate(date);
}

function excelSerialKey(serial) {
  if (!Number.isFinite(serial) || serial <= 0) return "";
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function sourceKey(value) {
  if (typeof value === "number" && value > 20000 && value < 80000) return excelSerialKey(value);
  return istKey(value);
}

function addDays(key, days) {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function dayDiff(left, right) {
  return Math.round((new Date(`${left}T00:00:00.000Z`) - new Date(`${right}T00:00:00.000Z`)) / 86400000);
}

function dateFromValue(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const key = istKey(value);
  return key ? new Date(`${key}T12:00:00.000Z`) : null;
}

function dateWithTime(key, timeSource) {
  const [year, month, day] = key.split("-").map(Number);
  const source = timeSource instanceof Date && !Number.isNaN(timeSource.getTime()) ? timeSource : null;
  return new Date(Date.UTC(
    year,
    month - 1,
    day,
    source?.getUTCHours() ?? 12,
    source?.getUTCMinutes() ?? 0,
    source?.getUTCSeconds() ?? 0,
    source?.getUTCMilliseconds() ?? 0,
  ));
}

function financialYear(key) {
  if (!key) return "";
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return `${start}-${start + 1}`;
}

function normalizeCode(value) {
  const text = String(value ?? "").trim().replace(/\.0+$/, "").replace(/\s+/g, "");
  return /^\d+$/.test(text) ? text.replace(/^0+(?=\d)/, "") : text;
}

function normalizeMrNo(value) {
  return String(value ?? "").trim().replace(/\.0+$/, "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

function amountPaise(value) {
  const parsed = Number(String(value ?? "").replace(/[,₹\s]/g, ""));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : null;
}

function pick(row, names) {
  for (const name of names) {
    if (row[name] !== undefined && row[name] !== null && String(row[name]).trim() !== "") return row[name];
  }
  const lookup = new Map(Object.keys(row).map((key) => [key.toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim(), key]));
  for (const name of names) {
    const actual = lookup.get(name.toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim());
    if (actual && row[actual] !== undefined && row[actual] !== null && String(row[actual]).trim() !== "") return row[actual];
  }
  return "";
}

function loadSource(files) {
  const studentMap = new Map();
  const feeMap = new Map();
  const loaded = [];
  for (const file of files) {
    if (!fs.existsSync(file)) {
      console.warn(`[skip] source workbook not found: ${file}`);
      continue;
    }
    const workbook = XLSX.readFile(file, { cellDates: false });
    let studentRows = 0;
    let feeRows = 0;
    for (const sheetName of workbook.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "", raw: true, blankrows: false });
      rows.forEach((row, index) => {
        const code = normalizeCode(pick(row, ["St_Code", "st_code", "student code", "code"]));
        if (!code) return;
        const admission = sourceKey(pick(row, ["D_O_A", "d_o_a", "admission date", "date of admission"]));
        if (admission) {
          studentRows += 1;
          const list = studentMap.get(code) ?? [];
          list.push({ key: admission, file, sheet: sheetName, row: index + 2 });
          studentMap.set(code, list);
        }
        const payment = sourceKey(pick(row, ["D_O_P", "d_o_p", "payment date", "date of payment"]));
        const mrNo = pick(row, ["MR_No", "mr_no", "receipt no", "receipt number"]);
        if (payment && mrNo !== "") {
          feeRows += 1;
          const key = `${code}|${normalizeMrNo(mrNo)}`;
          const list = feeMap.get(key) ?? [];
          list.push({ key: payment, amountPaise: amountPaise(pick(row, ["Amt_Paid", "amt_paid", "amount paid", "amount"])), file, sheet: sheetName, row: index + 2 });
          feeMap.set(key, list);
        }
      });
    }
    loaded.push({ file, studentRows, feeRows });
    console.log(`[source] ${file} -> ${studentRows} student dates, ${feeRows} fee dates`);
  }
  return { studentMap, feeMap, loaded };
}

function chooseSourceDate(oldKey, candidates, amount, fallbackShift) {
  const expected = addDays(oldKey, 1);
  if (!candidates.length) return fallbackShift ? expected : oldKey;
  const withAmount = amount === null || amount === undefined
    ? candidates
    : candidates.filter((candidate) => candidate.amountPaise === amount);
  const pool = withAmount.length ? withAmount : candidates;
  if (pool.some((candidate) => candidate.key === expected)) return expected;
  if (pool.some((candidate) => candidate.key === oldKey)) return oldKey;
  const closest = [...pool].sort((a, b) => Math.abs(dayDiff(expected, a.key)) - Math.abs(dayDiff(expected, b.key)))[0];
  return closest?.key || expected;
}

function dayBounds(key) {
  const [year, month, day] = key.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day) - IST_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 86400000) };
}

function inRange(key, from, to) {
  return key >= from && key <= to;
}

function benchmarkFromStudents(students) {
  const proposed = students.map((doc) => ({ key: doc.proposedKey, date: doc.proposedDate ?? doc.admissionDate }));
  const keys = proposed.map((item) => item.key).filter(Boolean);
  return {
    "2026-11-29": keys.filter((key) => key === "2026-11-29").length,
    "2026-11-30": keys.filter((key) => key === "2026-11-30").length,
    "2026-11-18..2026-11-30": keys.filter((key) => inRange(key, "2026-11-18", "2026-11-30")).length,
  };
}

function benchmarkFromFees(fees) {
  const rows = fees
    .map((doc) => ({ key: doc.proposedKey, amount: Number(doc.amountPaid ?? 0), mrNo: String(doc.mrNo ?? "") }))
    .filter((row) => row.key);
  const day = (key) => {
    const selected = rows.filter((row) => row.key === key);
    return {
      count: selected.length,
      amount: selected.reduce((sum, row) => sum + row.amount, 0),
      mrNos: selected.map((row) => row.mrNo).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    };
  };
  return {
    "2026-11-29": day("2026-11-29"),
    "2026-11-30": day("2026-11-30"),
    rangeCount: rows.filter((row) => inRange(row.key, "2026-11-18", "2026-11-30")).length,
  };
}

function studentBenchmarkOk(result) {
  return result["2026-11-29"] === 7 && result["2026-11-30"] === 2 && result["2026-11-18..2026-11-30"] === 67;
}

function feeBenchmarkOk(result) {
  return result["2026-11-29"].count === 18
    && result["2026-11-29"].amount === 14000
    && result["2026-11-29"].mrNos[0] === "5549"
    && result["2026-11-29"].mrNos[result["2026-11-29"].mrNos.length - 1] === "5566"
    && result["2026-11-30"].count === 9
    && result["2026-11-30"].amount === 8250
    && result["2026-11-30"].mrNos[0] === "5567"
    && result["2026-11-30"].mrNos[result["2026-11-30"].mrNos.length - 1] === "5575"
    && result.rangeCount === 223;
}

async function applyUpdates(collection, updates) {
  const chunkSize = 500;
  let modified = 0;
  for (let index = 0; index < updates.length; index += chunkSize) {
    const chunk = updates.slice(index, index + chunkSize);
    const operations = chunk.map((update) => ({
      updateOne: { filter: { _id: update._id }, update: { $set: update.set } },
    }));
    const result = await collection.bulkWrite(operations, { ordered: false });
    modified += result.modifiedCount ?? 0;
  }
  return modified;
}

async function verifyBenchmarks(db) {
  const studentDay = async (key) => {
    const { start, end } = dayBounds(key);
    return db.collection("students").countDocuments({ admissionDate: { $gte: start, $lt: end } });
  };
  const feeDay = async (key) => {
    const { start, end } = dayBounds(key);
    const rows = await db.collection("student_fee_payments")
      .find({ paymentDate: { $gte: start, $lt: end } })
      .project({ amountPaid: 1, mrNo: 1 })
      .toArray();
    return {
      count: rows.length,
      amount: rows.reduce((sum, row) => sum + Number(row.amountPaid ?? 0), 0),
      mrNos: rows.map((row) => String(row.mrNo ?? "")).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    };
  };
  const rangeStart = dayBounds("2026-11-18").start;
  const rangeEnd = dayBounds("2026-11-30").end;
  return {
    students: {
      "2026-11-29": await studentDay("2026-11-29"),
      "2026-11-30": await studentDay("2026-11-30"),
      "2026-11-18..2026-11-30": await db.collection("students").countDocuments({ admissionDate: { $gte: rangeStart, $lt: rangeEnd } }),
    },
    fees: {
      "2026-11-29": await feeDay("2026-11-29"),
      "2026-11-30": await feeDay("2026-11-30"),
      rangeCount: await db.collection("student_fee_payments").countDocuments({ paymentDate: { $gte: rangeStart, $lt: rangeEnd } }),
    },
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured");
  if (process.env.MONGODB_DNS_SERVERS) {
    dns.setServers(process.env.MONGODB_DNS_SERVERS.split(",").map((value) => value.trim()).filter(Boolean));
  }
  console.log(`[mode] ${args.apply ? "APPLY" : "DRY RUN"}${args.fallbackShift ? " (fallback +1 enabled)" : ""}`);
  const source = loadSource(args.excel);

  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const studentsCollection = db.collection("students");
  const feesCollection = db.collection("student_fee_payments");

  const allStudents = await studentsCollection.find({}).project({ stCode: 1, source: 1, admissionDate: 1, dateOfAdmission: 1 }).toArray();
  const allFees = await feesCollection.find({}).project({ stCode: 1, normalizedStCode: 1, source: 1, mrNo: 1, normalizedMrNo: 1, amountPaid: 1, paymentDate: 1, financialYear: 1, normalizedPaymentKey: 1 }).toArray();
  const studentById = new Map(allStudents.map((doc) => [String(doc._id), doc]));
  const feeById = new Map(allFees.map((doc) => [String(doc._id), doc]));

  const studentUpdates = [];
  const studentReport = new Map();
  for (const doc of allStudents) {
    const oldKey = istKey(doc.admissionDate) || istKey(doc.dateOfAdmission);
    studentReport.set(String(doc._id), { oldKey, proposedKey: oldKey, proposedDate: null, source: doc.source });
    if (doc.source !== "EXCEL_IMPORT" || !oldKey) continue;
    const candidates = source.studentMap.get(normalizeCode(doc.stCode)) ?? [];
    const proposedKey = chooseSourceDate(oldKey, candidates, null, args.fallbackShift);
    const proposedDate = dateWithTime(proposedKey, dateFromValue(doc.admissionDate) ?? dateFromValue(doc.dateOfAdmission));
    const currentAdmission = dateFromValue(doc.admissionDate);
    const currentDateOfAdmission = dateFromValue(doc.dateOfAdmission);
    const admissionChanged = !currentAdmission || currentAdmission.getTime() !== proposedDate.getTime();
    const dateOfAdmissionChanged = Boolean(doc.dateOfAdmission && (!currentDateOfAdmission || currentDateOfAdmission.getTime() !== proposedDate.getTime()));
    if (admissionChanged || dateOfAdmissionChanged) {
      const set = { admissionDate: proposedDate };
      if (doc.dateOfAdmission) set.dateOfAdmission = proposedDate;
      studentUpdates.push({ _id: doc._id, set });
    }
    studentReport.set(String(doc._id), { oldKey, proposedKey, proposedDate, source: doc.source });
  }

  const feeUpdates = [];
  const feeReport = new Map();
  for (const doc of allFees) {
    const oldKey = istKey(doc.paymentDate);
    const oldFinancialYear = String(doc.financialYear ?? "");
    const oldNormalizedMrNo = String(doc.normalizedMrNo ?? "") || normalizeMrNo(doc.mrNo);
    const oldKeyValue = String(doc.normalizedPaymentKey ?? "") || `${normalizeCode(doc.normalizedStCode || doc.stCode)}|${oldNormalizedMrNo}|${oldFinancialYear}`;
    feeReport.set(String(doc._id), { oldKey, proposedKey: oldKey, proposedDate: null, oldKeyValue, proposedKeyValue: oldKeyValue, source: doc.source });
    if (doc.source !== "EXCEL_IMPORT" || !oldKey) continue;
    const code = normalizeCode(doc.normalizedStCode || doc.stCode);
    const mrNo = normalizeMrNo(doc.mrNo);
    const candidates = source.feeMap.get(`${code}|${mrNo}`) ?? [];
    const proposedKey = chooseSourceDate(oldKey, candidates, amountPaise(doc.amountPaid), args.fallbackShift);
    const proposedDate = dateWithTime(proposedKey, doc.paymentDate);
    const proposedFinancialYear = financialYear(proposedKey);
    const proposedNormalizedMrNo = normalizeMrNo(doc.mrNo);
    const proposedKeyValue = `${code}|${proposedNormalizedMrNo}|${proposedFinancialYear}`;
    const set = {
      paymentDate: proposedDate,
      financialYear: proposedFinancialYear,
      normalizedMrNo: proposedNormalizedMrNo,
      normalizedPaymentKey: proposedKeyValue,
    };
    const dateChanged = proposedDate.getTime() !== new Date(doc.paymentDate).getTime();
    const keyChanged = proposedKeyValue !== oldKeyValue || proposedFinancialYear !== oldFinancialYear || proposedNormalizedMrNo !== oldNormalizedMrNo;
    if (dateChanged || keyChanged) feeUpdates.push({ _id: doc._id, set });
    feeReport.set(String(doc._id), {
      oldKey,
      proposedKey,
      proposedDate,
      oldKeyValue,
      proposedKeyValue,
      source: doc.source,
    });
  }

  const studentProposed = allStudents.map((doc) => {
    const report = studentReport.get(String(doc._id));
    return {
      ...doc,
      proposedKey: report?.proposedKey || "",
      proposedDate: report?.proposedDate || doc.admissionDate,
    };
  });
  const feeProposed = allFees.map((doc) => {
    const report = feeReport.get(String(doc._id));
    return {
      ...doc,
      proposedKey: report?.proposedKey || "",
      proposedDate: report?.proposedDate || doc.paymentDate,
      proposedKeyValue: report?.proposedKeyValue || "",
    };
  });

  const beforeStudents = benchmarkFromStudents(allStudents.map((doc) => ({ ...doc, proposedKey: istKey(doc.admissionDate), proposedDate: doc.admissionDate })));
  const beforeFees = benchmarkFromFees(allFees.map((doc) => ({ ...doc, proposedKey: istKey(doc.paymentDate), proposedDate: doc.paymentDate })));
  const afterStudents = benchmarkFromStudents(studentProposed);
  const afterFees = benchmarkFromFees(feeProposed);

  const affectedFeeIds = new Set(feeUpdates.map((update) => String(update._id)));
  const unaffectedFeeKeys = new Map();
  const unaffectedFeeComposites = new Map();
  for (const doc of allFees) {
    if (affectedFeeIds.has(String(doc._id))) continue;
    const key = String(doc.normalizedPaymentKey ?? "");
    if (key) unaffectedFeeKeys.set(key, doc._id);
    const composite = `${normalizeCode(doc.stCode)}|${String(doc.mrNo ?? "")}|${new Date(doc.paymentDate).toISOString()}|${Number(doc.amountPaid ?? 0)}`;
    unaffectedFeeComposites.set(composite, doc._id);
  }

  const proposedFeeKeyMap = new Map();
  const collisions = [];
  for (const update of feeUpdates) {
    const report = feeReport.get(String(update._id));
    const proposedKeyValue = String(update.set.normalizedPaymentKey ?? "");
    const existingId = unaffectedFeeKeys.get(proposedKeyValue);
    if (existingId) collisions.push(`normalizedPaymentKey collision: ${proposedKeyValue} (${update._id} -> ${existingId})`);
    const existingKeyId = proposedFeeKeyMap.get(proposedKeyValue);
    if (existingKeyId) collisions.push(`duplicate proposed normalizedPaymentKey: ${proposedKeyValue} (${existingKeyId} + ${update._id})`);
    proposedFeeKeyMap.set(proposedKeyValue, update._id);
    const doc = feeById.get(String(update._id));
    const composite = `${normalizeCode(doc?.stCode)}|${String(doc?.mrNo ?? "")}|${new Date(update.set.paymentDate).toISOString()}|${Number(doc?.amountPaid ?? 0)}`;
    const existingCompositeId = unaffectedFeeComposites.get(composite);
    if (existingCompositeId) collisions.push(`fee_payment_unique collision: ${composite} (${update._id} -> ${existingCompositeId})`);
    if (!report) continue;
  }

  const studentWithSource = studentUpdates.filter((update) => {
    const doc = studentById.get(String(update._id));
    return (source.studentMap.get(normalizeCode(doc?.stCode)) ?? []).length > 0;
  }).length;
  const feeWithSource = feeUpdates.filter((update) => {
    const doc = feeById.get(String(update._id));
    return (source.feeMap.get(`${normalizeCode(doc?.normalizedStCode || doc?.stCode)}|${normalizeMrNo(doc?.mrNo)}`) ?? []).length > 0;
  }).length;
  const financialYearChanges = feeUpdates.filter((update) => {
    const doc = feeById.get(String(update._id));
    return String(doc?.financialYear ?? "") !== String(update.set.financialYear ?? "");
  }).length;
  const manualFees = allFees.filter((doc) => doc.source === "MANUAL").length;
  const unchangedManualFees = allFees.filter((doc) => doc.source === "MANUAL" && !affectedFeeIds.has(String(doc._id))).length;

  console.log("\n[students]");
  console.log(`  import docs: ${allStudents.filter((doc) => doc.source === "EXCEL_IMPORT").length}`);
  console.log(`  updates: ${studentUpdates.length}`);
  console.log(`  matched to source workbook: ${studentWithSource}`);
  console.log(`  shifted by fallback +1 day: ${studentUpdates.length - studentWithSource}`);
  console.log(`  before: ${JSON.stringify(beforeStudents)}`);
  console.log(`  after:  ${JSON.stringify(afterStudents)}`);
  console.log(`  benchmark: ${studentBenchmarkOk(afterStudents) ? "PASS" : "FAIL"}`);
  for (const update of studentUpdates.slice(0, 10)) {
    const doc = studentById.get(String(update._id));
    console.log(`  change: stCode ${doc?.stCode ?? "?"} ${String(doc?.admissionDate ?? "")} -> ${update.set.admissionDate.toISOString()}`);
  }

  console.log("\n[fees]");
  console.log(`  import docs: ${allFees.filter((doc) => doc.source === "EXCEL_IMPORT").length}`);
  console.log(`  updates: ${feeUpdates.length}`);
  console.log(`  matched to source workbook: ${feeWithSource}`);
  console.log(`  shifted by fallback +1 day: ${feeUpdates.length - feeWithSource}`);
  console.log(`  financial-year changes: ${financialYearChanges}`);
  console.log(`  manual preserved: ${unchangedManualFees}/${manualFees}`);
  console.log(`  before: ${JSON.stringify(beforeFees)}`);
  console.log(`  after:  ${JSON.stringify(afterFees)}`);
  console.log(`  benchmark: ${feeBenchmarkOk(afterFees) ? "PASS" : "FAIL"}`);

  console.log("\n[related collections]");
  console.log("  Not modified: studentmasters, student_enrollments, student_master_profiles, student_fee_import_reviews.");
  console.log("  These legacy/import-review collections also show the same -1 day pattern but are not used by the dashboard.");

  if (collisions.length) {
    console.log("\n[collisions]");
    for (const collision of collisions) console.log(`  ${collision}`);
    throw new Error(`Aborting: ${collisions.length} unique-key collision(s) detected`);
  }
  console.log("\n[collisions] none");

  if (!args.apply) {
    console.log("\nDry run complete. Re-run with --apply to write the repair.");
    await mongoose.disconnect();
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(REPO_ROOT, "backups", `repair-ist-dates-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });
  const studentBackup = studentUpdates.map((update) => {
    const doc = studentById.get(String(update._id));
    return {
      _id: update._id,
      stCode: doc?.stCode ?? "",
      source: doc?.source ?? "",
      admissionDate: doc?.admissionDate ?? null,
      dateOfAdmission: doc?.dateOfAdmission ?? null,
      proposedAdmissionDate: update.set.admissionDate,
    };
  });
  const feeBackup = feeUpdates.map((update) => {
    const doc = feeById.get(String(update._id));
    return {
      _id: update._id,
      stCode: doc?.stCode ?? "",
      mrNo: doc?.mrNo ?? "",
      amountPaid: doc?.amountPaid ?? 0,
      paymentDate: doc?.paymentDate ?? null,
      financialYear: doc?.financialYear ?? "",
      normalizedPaymentKey: doc?.normalizedPaymentKey ?? "",
      proposed: update.set,
    };
  });
  fs.writeFileSync(path.join(backupDir, "students.json"), JSON.stringify(studentBackup, null, 2));
  fs.writeFileSync(path.join(backupDir, "fees.json"), JSON.stringify(feeBackup, null, 2));
  console.log(`\n[backup] ${backupDir}`);

  const modifiedStudents = await applyUpdates(studentsCollection, studentUpdates);
  const modifiedFees = await applyUpdates(feesCollection, feeUpdates);
  console.log(`[write] students modified: ${modifiedStudents}`);
  console.log(`[write] fees modified: ${modifiedFees}`);

  const verified = await verifyBenchmarks(db);
  console.log("\n[verify]");
  console.log(`  students: ${JSON.stringify(verified.students)}`);
  console.log(`  fees: ${JSON.stringify(verified.fees)}`);
  console.log(`  student benchmark: ${studentBenchmarkOk(verified.students) ? "PASS" : "FAIL"}`);
  console.log(`  fee benchmark: ${feeBenchmarkOk(verified.fees) ? "PASS" : "FAIL"}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
