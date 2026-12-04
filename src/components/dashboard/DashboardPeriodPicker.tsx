"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Period = "day" | "month" | "year";

type Props = { period: Period; value: string };

export default function DashboardPeriodPicker({ period, value }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<Period>(period);
  const [dateValue, setDateValue] = useState(value);

  useEffect(() => {
    setSelected(period);
    setDateValue(value);
  }, [period, value]);

  function apply(nextPeriod: Period, nextValue = "") {
    setSelected(nextPeriod);
    setDateValue(nextValue);
    const query = new URLSearchParams();
    query.set("period", nextPeriod);
    if (nextValue) query.set("date", nextValue);
    router.push(`/dashboard?${query.toString()}`);
  }

  return (
    <div className="period-picker">
      <div className="period-tabs">
        {(["day", "month", "year"] as const).map((item) => (
          <button
            key={item}
            type="button"
            className={selected === item ? "active" : ""}
            onClick={() => apply(item)}
          >
            {item === "day" ? "Day" : item === "month" ? "Month" : "Year"}
          </button>
        ))}
      </div>
      <label className="period-calendar">
        <span>
          {selected === "day"
            ? "Pick date"
            : selected === "month"
              ? "Pick month"
              : "Pick year"}
        </span>
        {selected === "year" ? (
          <input
            type="number"
            min={2000}
            max={2100}
            value={dateValue}
            placeholder="YYYY"
            onChange={(event) => apply("year", event.target.value)}
          />
        ) : (
          <input
            type={selected === "day" ? "date" : "month"}
            value={dateValue}
            onChange={(event) => apply(selected, event.target.value)}
          />
        )}
      </label>
    </div>
  );
}
