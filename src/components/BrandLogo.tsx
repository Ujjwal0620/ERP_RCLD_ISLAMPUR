"use client";
import Image from "next/image";
import { useState } from "react";
import { GraduationCap } from "lucide-react";
export default function BrandLogo({ compact = false }: { compact?: boolean }) {
    const [failed, setFailed] = useState(false);
    return <span className={compact ? "brand-logo brand-logo-compact" : "brand-logo"}>{!failed ? <Image src="/assets/logo.png" alt="RCLD Islampur logo" width={compact ? 34 : 42} height={compact ? 34 : 42} priority onError={() => setFailed(true)} className="brand-logo-image" /> : <span className="brand-logo-fallback"><GraduationCap size={compact ? 19 : 23} /></span>}</span>;
}