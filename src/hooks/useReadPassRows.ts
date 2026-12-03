"use client";

import { useCallback, useState } from "react";

import type { ReadPass } from "@/lib/types";

export type PassRow = {
  key: number;
  status: string;
  started_on: string;
  finished_on: string;
  finished_year: string;
  finished_local_time: string;
  finished_time_zone: string;
};

const fromPass = (p: ReadPass, key: number): PassRow => ({
  key,
  status: p.status,
  started_on: p.started_on ?? "",
  finished_on: p.finished_on ?? "",
  // A year is only shown when the exact finish date is unknown.
  finished_year: p.finished_on ? "" : p.finished_year ? String(p.finished_year) : "",
  finished_local_time: p.finished_on ? (p.finished_local_time ?? "") : "",
  finished_time_zone: p.finished_on ? (p.finished_time_zone ?? "") : "",
});

/** Editable read-through rows: change a field, add a reread, or remove the last one. */
export function useReadPassRows(passes: ReadPass[], today: string) {
  const [rows, setRows] = useState<PassRow[]>(() =>
    passes.length
      ? passes.map(fromPass)
      : [{ key: 0, status: "reading", started_on: "", finished_on: "", finished_year: "", finished_local_time: "", finished_time_zone: "" }],
  );
  const update = useCallback(
    (key: number, field: keyof Omit<PassRow, "key">, value: string) =>
      setRows((r) => r.map((row) => {
        if (row.key !== key) return row;
        if (field === "finished_on" && value !== row.finished_on)
          return { ...row, finished_on: value, finished_local_time: "", finished_time_zone: "" };
        if (field === "status" && value !== "finished")
          return { ...row, status: value, finished_local_time: "", finished_time_zone: "" };
        if (field === "finished_local_time") return { ...row, finished_local_time: value,
          finished_time_zone: value ? Intl.DateTimeFormat().resolvedOptions().timeZone || "" : "" };
        return { ...row, [field]: value };
      })),
    [],
  );
  const addReread = useCallback(
    () =>
      setRows((r) => [
        ...r,
        {
          key: Math.max(...r.map((x) => x.key)) + 1,
          status: "reading",
          started_on: today,
          finished_on: "",
          finished_year: "",
          finished_local_time: "",
          finished_time_zone: "",
        },
      ]),
    [today],
  );
  const removeLast = useCallback(() => setRows((r) => (r.length > 1 ? r.slice(0, -1) : r)), []);
  const entries = rows.map(({ status, started_on, finished_on, finished_year, finished_local_time, finished_time_zone }) => ({
    status,
    started_on,
    finished_on,
    finished_year,
    finished_local_time,
    finished_time_zone,
  }));
  return { rows, entries, update, addReread, removeLast };
}
