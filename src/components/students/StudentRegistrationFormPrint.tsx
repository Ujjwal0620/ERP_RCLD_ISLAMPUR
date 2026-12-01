"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";
import { printStudentForm } from "@/features/students/print/printStudentForm";
import { toPrintableStudent } from "@/features/students/print/studentForPrint";

export type RegistrationPrintStudent = Record<string, unknown>;

type Props = {
  student: RegistrationPrintStudent;
  enrollment?: Record<string, unknown> | null;
  identifierCode?: string;
  photoUrl?: string;
  label?: string;
  className?: string;
  isOpen?: boolean;
  onClose?: () => void;
};

function printable(props: Props) {
  return toPrintableStudent(props.student, props.enrollment, props.identifierCode, props.photoUrl);
}

export default function StudentRegistrationFormPrint(props: Props) {
  useEffect(() => {
    if (props.isOpen) {
      printStudentForm(printable(props));
      props.onClose?.();
    }
  }, [props]);
  return null;
}

export function StudentRegistrationFormPrintButton(props: Props) {
  return (
    <button type="button" className={props.className || "secondary-action"} onClick={() => printStudentForm(printable(props))}>
      <Printer size={15} /> {props.label || "Print Registration Form"}
    </button>
  );
}

export function RegistrationPrintPageView(props: Props & { studentId: string }) {
  useEffect(() => {
    const timer = setTimeout(() => printStudentForm(printable(props)), 250);
    return () => clearTimeout(timer);
  }, [props]);
  return (
    <section className="content-card">
      <div className="page-heading">
        <div>
          <span className="eyebrow">RCLD / REGISTRATION PRINT</span>
          <h1>Student Registration Form</h1>
          <p>The official A4 form opened in your browser print dialog. Choose A4 portrait with default margins.</p>
        </div>
        <StudentRegistrationFormPrintButton {...props} label="Print Again" />
      </div>
    </section>
  );
}
