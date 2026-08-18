"use client";
import { useEffect, useState } from "react";
import GradientField from "@/components/GradientField";
import Analysis from "@/components/stages/Analysis";
import type { Audience, RunEvent, RunResult } from "@/lib/types";
export default function Probe() {
  const [result, setResult] = useState<RunResult | null>(null);
  const [audience, setAudience] = useState<Audience>("business");
  const [out, setOut] = useState("pending");
  useEffect(() => {
    (async () => {
      const res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "https://kodata.pro/", audience: "business", device: "mobile", job: "informs", runs: 5, source: "sample" }) });
      for (const line of (await res.text()).split("\n")) {
        if (!line.trim()) continue;
        const e = JSON.parse(line) as RunEvent;
        if (e.type === "result") setResult(e.result);
      }
    })();
  }, []);
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => {
      const card = document.querySelectorAll<HTMLElement>(".reveal");
      const lines: string[] = [];
      card.forEach((c, i) => {
        c.scrollIntoView();
        const rect = c.getBoundingClientRect();
        lines.push(`reveal#${i} in=${c.dataset.in} top=${Math.round(rect.top)} opacity=${getComputedStyle(c).opacity}`);
      });
      setTimeout(() => {
        const bars = document.querySelectorAll<SVGRectElement>("svg .dia-grow");
        bars.forEach((b, i) => {
          const cs = getComputedStyle(b);
          lines.push(`bar#${i} play=${cs.animationPlayState} name=${cs.animationName} delay=${cs.animationDelay} transform=${cs.transform} box=${cs.transformBox} origin=${cs.transformOrigin} w=${Math.round(b.getBoundingClientRect().width)}`);
        });
        const arcs = document.querySelectorAll<SVGCircleElement>("svg .dia-sweep");
        arcs.forEach((a, i) => {
          const cs = getComputedStyle(a);
          lines.push(`arc#${i} play=${cs.animationPlayState} dashoffset=${cs.strokeDashoffset} dasharray=${cs.strokeDasharray}`);
        });
        setOut(lines.join("\n"));
      }, 2500);
    }, 1500);
    return () => clearTimeout(t);
  }, [result]);
  if (!result) return <div className="p-10 text-white">loading…</div>;
  return (<><GradientField tone="report" />
    <pre id="probe-out" style={{position:"fixed",zIndex:99,bottom:0,left:0,fontSize:10,color:"#0f0",background:"#000"}}>{out}</pre>
    <Analysis result={result} audience={audience} onAudience={setAudience} onConclude={() => {}} onRestart={() => {}} /></>);
}
