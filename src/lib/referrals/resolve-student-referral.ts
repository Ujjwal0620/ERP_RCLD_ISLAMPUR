import mongoose from "mongoose";
import Referral from "@/models/Referral";
import Employee from "@/models/Employee";

export type ResolvedStudentReferral = {
  referralId: string;
  referralName: string;
  marketingEmployeeId: string;
  marketingEmployeeName: string;
  reference: string;
};

const text = (value: unknown) => String(value ?? "").trim();

/**
 * Resolves referral/marketing fields for a student write.
 * - If referralId is provided: must exist and be Active (or allow existing stored id).
 * - If only referralName is provided: keeps it as reference text (no hard link).
 * Never throws on missing optional fields; returns null when no referral data was supplied.
 */
export async function resolveStudentReferralInput(
  body: Record<string, unknown>,
  options: { allowInactiveId?: string } = {},
): Promise<ResolvedStudentReferral | null | { error: string; status: number }> {
  const referralId = text(body.referralId);
  const referralNameInput = text(body.referralName);
  const marketingEmployeeIdInput = text(body.marketingEmployeeId);
  const marketingEmployeeNameInput = text(body.marketingEmployeeName);

  // Explicit clear: referralId passed as empty string with referralName also empty means clear.
  const touched = body.referralId !== undefined || body.referralName !== undefined || body.marketingEmployeeId !== undefined || body.marketingEmployeeName !== undefined || body.reference !== undefined;
  if (!touched) return null;

  if (!referralId && !referralNameInput && !marketingEmployeeIdInput && !marketingEmployeeNameInput) {
    return { referralId: "", referralName: "", marketingEmployeeId: "", marketingEmployeeName: "", reference: text(body.reference) };
  }

  if (referralId) {
    if (!mongoose.isValidObjectId(referralId)) return { error: "Selected referral is invalid.", status: 400 };
    const referral = await Referral.findById(referralId).lean();
    if (!referral) return { error: "Selected referral was not found.", status: 400 };
    if (String(referral.status) !== "Active" && String(referral._id) !== options.allowInactiveId) {
      return { error: "Selected referral is inactive. Choose an active referral.", status: 400 };
    }
    return {
      referralId: String(referral._id),
      referralName: String(referral.name || ""),
      marketingEmployeeId: String(referral.marketingEmployeeId || ""),
      marketingEmployeeName: String(referral.marketingEmployeeName || ""),
      reference: String(referral.name || ""),
    };
  }

  // No linked referralId: allow manual referral name/reference (backward compatible).
  let marketingEmployeeName = marketingEmployeeNameInput;
  let marketingEmployeeId = marketingEmployeeIdInput;
  if (marketingEmployeeIdInput) {
    const employee = mongoose.isValidObjectId(marketingEmployeeIdInput)
      ? await Employee.findById(marketingEmployeeIdInput).select("_id fullName").lean()
      : await Employee.findOne({ employeeId: marketingEmployeeIdInput.toUpperCase() }).select("_id fullName").lean();
    if (employee) {
      marketingEmployeeId = String(employee._id);
      marketingEmployeeName = String((employee as { fullName?: string }).fullName || marketingEmployeeName);
    }
  }
  const referralName = referralNameInput;
  return {
    referralId: "",
    referralName,
    marketingEmployeeId,
    marketingEmployeeName,
    reference: referralName || text(body.reference),
  };
}
