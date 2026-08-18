"use client";
/* TEMPORARY screenshot probe — renders the analysis stage from the sample run. */
import { useEffect, useState } from "react";
import GradientField from "@/components/GradientField";
import Analysis from "@/components/stages/Analysis";
import type { Audience, RunEvent, RunResult } from "@/lib/types";

export default function Probe() {
  const [result, setResult] = useState<RunResult | null>(null);
  const [audience, setAudience] = useState<Audience>("business");
  useEffect(() => {
    (async () => {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "https://kodata.pro/", audience: "business", device: "mobile", job: "informs", runs: 5, source: "sample" }),
      });
      const text = await res.text();
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        const e = JSON.parse(line) as RunEvent;
        if (e.type === "result") setResult(e.result);
      }
    })();
  }, []);
  if (!result) return <div className="p-10 text-white">loading…</div>;
  return (
    <>
      <GradientField tone="report" />
      <Analysis result={result} audience={audience} onAudience={setAudience} onConclude={() => {}} onRestart={() => {}} />
    </>
  );
}
