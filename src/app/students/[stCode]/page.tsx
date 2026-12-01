import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ stCode: string }>; searchParams: Promise<{ tab?: string }> };

export default async function StudentByCodePage({ params, searchParams }: Params) {
  const { stCode } = await params;
  const { tab } = await searchParams;
  const suffix = tab ? `?tab=${encodeURIComponent(tab)}` : "";
  redirect(`/dashboard/students/${encodeURIComponent(stCode)}${suffix}`);
}
