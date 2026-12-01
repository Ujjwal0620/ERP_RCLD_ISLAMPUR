"use client";
import { Printer } from "lucide-react";
import { printStudentForm } from "@/features/students/print/printStudentForm";
import { toPrintableStudent } from "@/features/students/print/studentForPrint";

type Props = {
  student: Record<string, unknown>;
  enrollment?: Record<string, unknown> | null;
  identifierCode?: string;
  photoUrl?: string;
  label?: string;
  className?: string;
};

export default function RegistrationPrintButton({ student, enrollment = null, identifierCode = "", photoUrl = "", label = "Print Registration Form", className = "secondary-action" }: Props) {
  const printable = toPrintableStudent(student, enrollment, identifierCode, photoUrl);
  return (
    <button type="button" className={className} onClick={() => printStudentForm(printable)}>
      <Printer size={15} /> {label}
    </button>
  );
}
