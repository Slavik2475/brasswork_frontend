"use strict";

// The backend is a separate service. `config.js` sets the default; ?api=…
// overrides it, which is handy when the API runs on another port.
const QUERY = new URLSearchParams(window.location.search);
const API_BASE = (QUERY.get("api") || window.BRASSWORK_API || "").replace(/\/+$/, "");

const state = {
  selected: null,
  detail: null,
};

const AREA_LABELS = {
  WOOD: "Woodshop",
  ELEC: "Electronics bench",
  PRINT3D: "3D printers",
  LASER: "Laser cutter",
  TEXT: "Textiles studio",
  METAL: "Metal shop",
};

const DECISION_LABELS = {
  book_induction: "Book induction",
  request_info: "Ask for more info",
  decline: "Decline",
};

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([key, value]) => {
    if (value === null || value === undefined) return;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "html") node.innerHTML = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  });
  (children || []).forEach((child) => {
    if (child === null || child === undefined) return;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  });
  return node;
}

async function api(path, options) {
  let response;
  try {
    response = await fetch(API_BASE + path, options);
  } catch (error) {
    throw new Error(`cannot reach the review API at ${API_BASE || "this origin"}`);
  }
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = await response.json();
      if (body && body.detail) detail = body.detail;
    } catch (error) {
      /* keep the status text */
    }
    throw new Error(detail);
  }
  return response.json();
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function loadSummary() {
  try {
    const summary = await api("/api/summary");
    const parts = [
      `${summary.applications} applications`,
      `${summary.needs_review} need review`,
      `${summary.decided} decided`,
    ];
    document.getElementById("summary").textContent = parts.join(" · ");
  } catch (error) {
    document.getElementById("summary").textContent = "";
  }
}

async function loadList() {
  const params = new URLSearchParams();
  const search = document.getElementById("search").value.trim();
  const review = document.getElementById("filter-review").value;
  const decision = document.getElementById("filter-decision").value;
  const area = document.getElementById("filter-area").value;
  const rule = document.getElementById("filter-rule").value;
  if (search) params.set("q", search);
  if (review) params.set("review", review);
  if (decision) params.set("decision", decision);
  if (area) params.set("area", area);
  if (rule) params.set("rule", rule);

  const data = await api(`/api/applications?${params.toString()}`);
  const list = document.getElementById("list");
  list.replaceChildren();
  document.getElementById("list-count").textContent =
    `${data.count} application${data.count === 1 ? "" : "s"}`;

  data.applications.forEach((item) => {
    const entry = el("li", {
      class:
        "list-item" +
        (item.needs_review ? " flagged" : "") +
        (item.application_id === state.selected ? " selected" : ""),
      tabindex: "0",
      onclick: () => selectApplication(item.application_id),
      onkeydown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectApplication(item.application_id);
        }
      },
    }, [
      el("div", { class: "list-line" }, [
        el("span", { class: "list-name", text: item.name || "(no name)" }),
        el("span", { class: "list-id", text: item.application_id }),
      ]),
      el("div", { class: "list-line secondary" }, [
        el("span", { text: item.areas.map((a) => AREA_LABELS[a] || a).join(", ") }),
        item.decision ? el("span", { class: "pill decided", text: DECISION_LABELS[item.decision] || item.decision }) : null,
      ]),
      item.tags && item.tags.length
        ? el("div", { class: "tag-row" }, item.tags.map((tag) => el("span", { class: "tag", text: tag })))
        : null,
    ]);
    list.append(entry);
  });
}

async function selectApplication(applicationId) {
  state.selected = applicationId;
  document.querySelectorAll(".list-item").forEach((node) => node.classList.remove("selected"));
  const detail = document.getElementById("detail");
  detail.replaceChildren(el("p", { class: "empty", text: "Loading…" }));
  try {
    state.detail = await api(`/api/applications/${encodeURIComponent(applicationId)}`);
    renderDetail(state.detail);
    await loadList();
  } catch (error) {
    detail.replaceChildren(el("p", { class: "empty", text: `Could not load: ${error.message}` }));
  }
}

function renderDetail(data) {
  const application = data.application || {};
  const draft = data.draft || {};
  const applicant = application.applicant || {};
  const availability = application.availability || {};
  const detail = document.getElementById("detail");
  detail.replaceChildren();

  const heading = el("div", { class: "detail-head" }, [
    el("div", {}, [
      el("h2", { text: applicant.name || "(no name)" }),
      el("p", { class: "muted", text: `${application.application_id} · submitted ${formatDate(application.submitted_at)} · ${application.channel || "unknown channel"}` }),
    ]),
    el("div", { class: "contact" }, [
      applicant.email ? el("div", { text: applicant.email }) : null,
      applicant.phone ? el("div", { text: applicant.phone }) : null,
      applicant.date_of_birth ? el("div", { class: "muted", text: `Date of birth ${applicant.date_of_birth}` }) : null,
    ]),
  ]);
  detail.append(heading);

  detail.append(
    el("section", { class: "card" }, [
      el("h3", { text: "Application" }),
      el("dl", { class: "facts" }, [
        el("dt", { text: "Requested areas" }),
        el("dd", { text: (application.requested_areas || []).map((a) => `${AREA_LABELS[a] || a} (${a})`).join(", ") || "none" }),
        el("dt", { text: "Availability" }),
        el("dd", {}, [
          el("div", { text: availability.timezone || "timezone not given" }),
          el("div", { class: "muted", text: (availability.windows || []).map((w) => `${w.day} ${w.from}–${w.to}`).join(", ") || "no windows given" }),
          availability.notes ? el("div", { class: "quote-inline", text: availability.notes }) : null,
        ]),
        application.guardian ? el("dt", { text: "Guardian" }) : null,
        application.guardian
          ? el("dd", { text: `${application.guardian.name || ""} (${application.guardian.relationship || "relationship not given"}) · ${application.guardian.email || ""} ${application.guardian.phone || ""}` })
          : null,
        el("dt", { text: "Inductions on record" }),
        el("dd", {
          text: (application.inductions || []).length
            ? application.inductions.map((i) => `${i.induction} (${i.completed_on})`).join(", ")
            : "none",
        }),
      ]),
      el("div", { class: "freetext" }, [
        el("div", {}, [el("h4", { text: "Experience" }), el("blockquote", { text: application.experience || "(empty)" })]),
        el("div", {}, [el("h4", { text: "Project idea" }), el("blockquote", { text: application.project_idea || "(empty)" })]),
      ]),
    ])
  );

  detail.append(renderRules(data.rule_checks || []));

  detail.append(
    el("section", { class: "card draft" }, [
      el("div", { class: "card-head" }, [
        el("h3", { text: "Model draft" }),
        el("span", { class: "badge draft-badge", text: "Draft — not a decision" }),
      ]),
      el("p", { class: "muted small", text: `Produced by ${draft.drafted_by === "llm" ? `the model${draft.model ? " (" + draft.model + ")" : ""}` : "the offline drafter"}. Nothing here has been decided.` }),
      el("p", { class: "summary", text: draft.summary || "" }),
      draft.tags && draft.tags.length
        ? el("div", { class: "tag-row" }, draft.tags.map((tag) => el("span", { class: "tag", text: tag })))
        : el("p", { class: "muted", text: "No tags drafted." }),
      draft.suggested_areas && draft.suggested_areas.length
        ? el("div", { class: "block" }, [
            el("h4", { text: "Suggested areas" }),
            el("ul", { class: "plain" }, draft.suggested_areas.map((item) =>
              el("li", {}, [el("strong", { text: item.area_id }), ` — ${item.reason}`])
            )),
          ])
        : null,
      draft.evidence && draft.evidence.length
        ? el("div", { class: "block" }, [
            el("h4", { text: "Quoted from the applicant" }),
            el("ul", { class: "plain" }, draft.evidence.map((item) =>
              el("li", {}, [el("span", { class: "field", text: item.field }), el("blockquote", { class: "quote-inline", text: item.quote })])
            )),
          ])
        : null,
      draft.questions_for_staff && draft.questions_for_staff.length
        ? el("div", { class: "block" }, [
            el("h4", { text: "Questions for staff" }),
            el("ul", { class: "plain" }, draft.questions_for_staff.map((question) => el("li", { text: question }))),
          ])
        : null,
      draft.needs_review
        ? el("div", { class: "block review" }, [
            el("h4", { text: "Why this needs a person" }),
            el("ul", { class: "plain" }, (draft.review_reasons || []).map((reason) => el("li", { text: reason }))),
          ])
        : null,
    ])
  );

  detail.append(renderDecision(data));
}

function renderRules(rows) {
  if (!rows.length) {
    return el("section", { class: "card" }, [
      el("h3", { text: "Rule checks" }),
      el("p", { class: "muted", text: "No rule checks for this application." }),
    ]);
  }
  const grouped = {};
  rows.forEach((row) => {
    grouped[row.area_id] = grouped[row.area_id] || [];
    grouped[row.area_id].push(row);
  });
  const sections = Object.keys(grouped).sort().map((areaId) =>
    el("div", { class: "rule-group" }, [
      el("h4", { text: `${AREA_LABELS[areaId] || areaId} (${areaId})` }),
      el("table", { class: "rules" }, [
        el("tbody", {}, grouped[areaId].map((row) =>
          el("tr", { class: `result-${row.result}` }, [
            el("td", { class: "check", text: row.check }),
            el("td", {}, [el("span", { class: `pill ${row.result}`, text: row.result })]),
            el("td", { class: "detail", text: row.detail }),
          ])
        )),
      ]),
    ])
  );
  return el("section", { class: "card" }, [el("h3", { text: "Rule checks (from code, not the model)" })].concat(sections));
}

function renderDecision(data) {
  const current = data.decision;
  const form = el("form", { class: "decision-form", onsubmit: (event) => saveDecision(event) });

  const options = el("div", { class: "decision-options" }, Object.entries(DECISION_LABELS).map(([value, label]) =>
    el("label", { class: "radio" }, [
      el("input", { type: "radio", name: "decision", value: value, checked: current && current.decision === value ? "checked" : null }),
      el("span", { text: label }),
    ])
  ));

  const textarea = el("textarea", {
    id: "decision-reason",
    rows: "3",
    placeholder: "Reason (required to decline; useful for any decision)",
  });
  if (current && current.reason) textarea.value = current.reason;

  const by = el("input", { id: "decided-by", type: "text", placeholder: "Your name", value: current ? current.decided_by : "" });

  form.append(
    el("h3", { text: "Staff decision" }),
    el("p", { class: "muted small", text: "This is the decision. It is stored separately from the draft and every change is kept in the history." }),
    current
      ? el("p", { class: "current-decision" }, [
          el("strong", { text: DECISION_LABELS[current.decision] || current.decision }),
          ` · ${formatDate(current.decided_at)}${current.decided_by ? " · " + current.decided_by : ""}`,
        ])
      : el("p", { class: "muted", text: "No decision recorded yet." }),
    options,
    textarea,
    el("div", { class: "form-row" }, [by, el("button", { type: "submit", class: "button primary", text: "Save decision" })]),
    el("p", { id: "decision-error", class: "error", role: "alert" })
  );

  const history = el("div", { class: "history" }, [
    el("h4", { text: "Decision history" }),
    data.history && data.history.length
      ? el("ol", { class: "plain" }, data.history.map((entry) =>
          el("li", {}, [
            el("strong", { text: DECISION_LABELS[entry.decision] || entry.decision }),
            ` · ${formatDate(entry.changed_at)}${entry.changed_by ? " · " + entry.changed_by : ""}`,
            entry.reason ? el("div", { class: "muted", text: entry.reason }) : null,
          ])
        ))
      : el("p", { class: "muted", text: "No changes yet." }),
  ]);

  return el("section", { class: "card decision" }, [form, history]);
}

async function saveDecision(event) {
  event.preventDefault();
  const form = event.target;
  const errorNode = document.getElementById("decision-error");
  errorNode.textContent = "";
  const selected = form.querySelector('input[name="decision"]:checked');
  if (!selected) {
    errorNode.textContent = "Choose a decision first.";
    return;
  }
  const payload = {
    application_id: state.selected,
    decision: selected.value,
    reason: document.getElementById("decision-reason").value,
    decided_by: document.getElementById("decided-by").value || "staff",
  };
  try {
    await api("/api/decisions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    await selectApplication(state.selected);
    await loadSummary();
  } catch (error) {
    errorNode.textContent = error.message;
  }
}

function fillAreaFilter() {
  const select = document.getElementById("filter-area");
  Object.entries(AREA_LABELS).forEach(([value, label]) => {
    select.append(el("option", { value, text: `${label} (${value})` }));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("export-link").href = API_BASE + "/export/decisions.csv";
  fillAreaFilter();
  ["search", "filter-review", "filter-decision", "filter-area", "filter-rule"].forEach((id) => {
    const node = document.getElementById(id);
    const eventName = id === "search" ? "input" : "change";
    node.addEventListener(eventName, () => {
      loadList().catch((error) => {
        document.getElementById("list-count").textContent = error.message;
      });
    });
  });
  loadSummary();
  loadList().catch((error) => {
    document.getElementById("list-count").textContent = `Could not load applications: ${error.message}`;
    document.getElementById("detail").replaceChildren(
      el("p", { class: "empty", text: `Could not reach the review API at ${API_BASE || "this origin"}. Start it with: cd backend && python -m api.server` })
    );
  });
});
