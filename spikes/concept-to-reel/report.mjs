// THROWAWAY SPIKE: the report page for run.mjs.
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const avg = (xs) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "–");

export function report(out, fieldName) {
  const scripts = out.results.flatMap((r) => r.scripts);
  const scored = scripts.filter((s) => s.scored?.scores);
  const ideaRows = out.results.flatMap((r) => r.ideas.rows);
  const dims = ["idea", "filmable", "true", "ad"];
  const summary = `
    <div class="tiles">
      <div><b>${ideaRows.length}</b><span>ideas written</span></div>
      <div><b>${ideaRows.filter((r) => r.problems.length).length}</b><span>ideas that broke a rule</span></div>
      <div><b>${scripts.length}</b><span>scripts written</span></div>
      <div><b>${scripts.filter((s) => s.check.problems.length).length}</b><span>scripts that broke a rule</span></div>
      ${dims.map((d) => `<div><b>${avg(scored.map((s) => s.scored.scores[d]))}</b><span>${d}, out of 5 (${esc(out.judge ?? "no judge")})</span></div>`).join("")}
    </div>`;

  const concept = (r) => {
    const c = r.concept;
    return `<section>
      <h2>${esc(c.name)}</h2>
      <p class="muted">${esc(c.idea)} ${esc(c.onScreen)} on screen, ${esc(c.sound)}. Uses ${c.variables.map(fieldName).join(", ")}.
        ${r.ideas.combos} possible combinations; the ideas differ on ${r.ideas.spread === null ? "–" : Math.round(r.ideas.spread * 100) + "%"} of their variables on average.</p>
      <table><thead><tr><th>Idea</th>${c.variables.map((k) => `<th>${esc(fieldName(k))}</th>`).join("")}<th>Rule check</th></tr></thead><tbody>
      ${r.ideas.rows.map((i) => `<tr><td>${esc(i.line)}</td>${c.variables.map((k) => `<td>${esc(i.got[k])}</td>`).join("")}<td class="${i.problems.length ? "bad" : "ok"}">${i.problems.length ? i.problems.map(esc).join("<br>") : "passes"}</td></tr>`).join("")}
      </tbody></table>
      ${r.scripts.map((s) => `<article>
        <h3>${esc(s.idea.line)}</h3>
        <p class="muted">${esc(s.script.location)} · ${s.check.total} s · ${s.check.vo} spoken words ·
          <span class="${s.check.problems.length ? "bad" : "ok"}">${s.check.problems.length ? s.check.problems.map(esc).join("; ") : "passes the rule check"}</span></p>
        <table><thead><tr><th>Beat</th><th>s</th><th>Shot</th><th>Voiceover</th><th>On-screen text</th></tr></thead><tbody>
        ${s.script.shots.map((x) => `<tr><td>${esc(x.label)}</td><td>${x.seconds}</td><td>${esc(x.shot)}</td><td>${esc(x.voiceover)}</td><td>${esc(x.onScreenText)}</td></tr>`).join("")}
        </tbody></table>
        ${s.scored?.scores ? `<p class="judge">${dims.map((d) => `${d} <b>${s.scored.scores[d]}</b>`).join(" · ")}<br>Biggest problem: ${esc(s.scored.worst)}<br>${esc(s.scored.verdict)}</p>` : s.scored?.error ? `<p class="bad">Judge failed: ${esc(s.scored.error)}</p>` : ""}
      </article>`).join("")}
    </section>`;
  };

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Concept to reel spike</title><meta name="claude:search" content="A spike report on writing short product reels from a template. It lists the idea lines and 20-second shot lists a model wrote for five skincare reel formats, with rule checks and a second model's scores out of five. A test report or evaluation write-up.">
<style>
  :root { --bg:#f7f7f9; --card:#fff; --ink:#14161c; --muted:#646a78; --line:#dfe1e8; --ok:#1d7a46; --bad:#b3261e; }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.5 "Segoe UI", system-ui, sans-serif; }
  main { max-width:1080px; margin:0 auto; padding:32px 20px 60px; display:flex; flex-direction:column; gap:24px; }
  h1 { margin:0; font-size:26px; } h2 { margin:0; font-size:20px; } h3 { margin:0; font-size:16px; }
  p { margin:0; } .muted { color:var(--muted); }
  section, article { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:18px; display:flex; flex-direction:column; gap:12px; }
  article { background:var(--bg); }
  table { border-collapse:collapse; width:100%; font-size:14px; } th, td { text-align:left; vertical-align:top; padding:6px 10px; border-top:1px solid var(--line); }
  th { color:var(--muted); font-weight:600; border-top:0; }
  .ok { color:var(--ok); } .bad { color:var(--bad); }
  .tiles { display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:10px; }
  .tiles div { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px 14px; display:flex; flex-direction:column; }
  .tiles b { font-size:24px; } .tiles span { color:var(--muted); font-size:13px; }
  .judge { border-left:3px solid var(--line); padding-left:12px; }
  details { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:14px 18px; } pre { white-space:pre-wrap; font-size:13px; }
</style></head><body><main>
  <header><h1>Concept to reel spike</h1>
  <p class="muted">${esc(out.at)} · written by ${esc(out.writer)} · product: ${esc(out.product.name)} (${out.link ? "read from its page" : "typed in, from the design spec's Skin example"}).
  ${out.hidden.length ? `Not offered for this product type: ${out.hidden.map(esc).join(", ")}.` : ""} No video was made.</p></header>
  ${summary}
  ${out.link ? `<section><h2>The product, read from its page</h2>
    <p class="muted"><a href="${esc(out.link)}">${esc(out.product.pageTitle || out.link)}</a> · ${out.product.pageChars} characters read · ${out.product.pictures.length} pictures found</p>
    <table><thead><tr><th>Detail</th><th>Answer</th><th>Words on the page</th><th>Where it stands</th></tr></thead><tbody>
    ${out.product.evidence.map((e) => `<tr><td>${esc(e.key === "may_say" ? "May say" : fieldName(e.key))}</td><td>${esc(e.value)}</td><td class="muted">${esc(e.quote)}</td><td class="${e.state === "not found" ? "bad" : e.state === "page" ? "ok" : "muted"}">${e.state === "page" ? "on the page" : e.state === "suggested" ? "suggested, not on the page" : "not on the page: thrown out"}</td></tr>`).join("")}
    </tbody></table>
    ${out.stuck.length ? `<p class="bad">Could not run: ${out.stuck.map((s) => `${esc(s.name)} (the product has no ${s.missing.map(esc).join(", ")})`).join("; ")}</p>` : ""}
  </section>` : ""}
  ${out.results.map(concept).join("")}
  <details><summary>The three prompts used</summary><pre>${esc(out.prompts.ideas)}\n\n────────\n\n${esc(out.prompts.script)}\n\n────────\n\n${esc(out.prompts.judge)}</pre></details>
</main></body></html>`;
}
